const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const multer = require('multer');
const fs = require('fs-extra');
const path = require('path');
const config = require('./config');
const db = require('./database');
const MedicalAnalyzer = require('./medicalAnalyzer');
const OpenAIService = require('./openaiService');
const winston = require('winston');

// Настройка логирования
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'bot.log' }),
    new winston.transports.Console()
  ]
});

// Создание бота с webhook для продакшена
const isProduction = process.env.NODE_ENV === 'production';
const bot = new TelegramBot(config.TELEGRAM_BOT_TOKEN, { 
  polling: !isProduction,
  webHook: isProduction ? { port: process.env.PORT || 3000 } : false
});

// Настройка Express для webhook
const app = express();
app.use(express.json());

// Health check endpoint для Render
app.get('/', (req, res) => {
  res.json({ 
    status: 'ok', 
    service: 'Medical Therapist Bot',
    timestamp: new Date().toISOString()
  });
});

// Настройка multer для загрузки файлов
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = path.join(__dirname, config.UPLOAD_PATH);
    fs.ensureDirSync(uploadPath);
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage: storage,
  limits: { fileSize: config.MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Только PDF файлы разрешены'), false);
    }
  }
});

// Инициализация анализатора и OpenAI
const medicalAnalyzer = new MedicalAnalyzer();
const openaiService = new OpenAIService();

// Состояния пользователей
const userStates = new Map();

// Команды бота
bot.onText(/\/start/, async (msg) => {
  try {
    const chatId = msg.chat.id;
    const user = msg.from;
    
    // Создание пользователя в БД
    await db.createUser(user.id, user.username, user.first_name, user.last_name);
    
    const welcomeMessage = `
🏥 *Добро пожаловать в Персонального Терапевта!*

Я ваш личный медицинский консультант. Вот что я умею:

📋 *Анализ медицинских данных:*
• Загружайте PDF анализы
• Получайте подробную расшифровку
• Отслеживайте динамику показателей

💊 *Консультации по лечению:*
• Подбор дозировок лекарств
• Рекомендации по терапии
• Контроль приема препаратов

📊 *Мониторинг здоровья:*
• Оценка состояния здоровья
• Предупреждение о рисках
• Планирование обследований

*Отправьте мне PDF файл с анализами или задайте вопрос!*
    `;
    
    await bot.sendMessage(chatId, welcomeMessage, { parse_mode: 'Markdown' });
    logger.info(`Новый пользователь: ${user.id} - ${user.first_name}`);
  } catch (error) {
    logger.error('Ошибка команды /start:', error);
    await bot.sendMessage(msg.chat.id, '❌ Произошла ошибка. Попробуйте позже.');
  }
});

bot.onText(/\/help/, async (msg) => {
  try {
    const helpMessage = `
🔧 *Доступные команды:*

📋 */start* - Начать работу с ботом
📊 */analyses* - Показать все ваши анализы
💊 */medications* - Ваши лекарства
❓ */consultation* - Задать вопрос врачу
📈 */health* - Общая оценка здоровья
🔧 */help* - Эта справка

*Для загрузки анализов просто отправьте PDF файл!*
    `;
    
    await bot.sendMessage(msg.chat.id, helpMessage, { parse_mode: 'Markdown' });
  } catch (error) {
    logger.error('Ошибка команды /help:', error);
  }
});

// Обработка PDF файлов
bot.on('document', async (msg) => {
  try {
    const chatId = msg.chat.id;
    const document = msg.document;
    
    if (!document.mime_type || document.mime_type !== 'application/pdf') {
      await bot.sendMessage(chatId, '❌ Пожалуйста, отправьте PDF файл с медицинскими анализами.');
      return;
    }
    
    await bot.sendMessage(chatId, '📋 Обрабатываю ваш анализ...');
    
    // Получение файла
    const file = await bot.getFile(document.file_id);
    const filePath = path.join(__dirname, config.UPLOAD_PATH, `${Date.now()}-${document.file_name}`);
    
    // Скачивание файла
    const response = await fetch(file.file_path);
    const buffer = await response.arrayBuffer();
    await fs.writeFile(filePath, Buffer.from(buffer));
    
    // Анализ файла
    const analysis = await medicalAnalyzer.analyzePDF(filePath);
    
    // Сохранение в БД
    const user = await db.getUserByTelegramId(msg.from.id);
    await db.saveMedicalRecord(
      user.id,
      document.file_name,
      filePath,
      analysis.analysisType,
      analysis.date,
      analysis.parameters,
      analysis.healthAnalysis
    );
    
    // Формирование ответа
    const responseMessage = formatAnalysisResponse(analysis);
    
    await bot.sendMessage(chatId, responseMessage, { parse_mode: 'Markdown' });
    
    // Очистка файла
    await fs.remove(filePath);
    
    logger.info(`Анализ обработан для пользователя ${msg.from.id}: ${document.file_name}`);
  } catch (error) {
    logger.error('Ошибка обработки PDF:', error);
    await bot.sendMessage(msg.chat.id, '❌ Ошибка при обработке файла. Проверьте формат и попробуйте снова.');
  }
});

// Команда показа всех анализов
bot.onText(/\/analyses/, async (msg) => {
  try {
    const chatId = msg.chat.id;
    const user = await db.getUserByTelegramId(msg.from.id);
    const records = await db.getUserMedicalRecords(user.id);
    
    if (records.length === 0) {
      await bot.sendMessage(chatId, '📋 У вас пока нет загруженных анализов.');
      return;
    }
    
    let message = '📊 *Ваши анализы:*\n\n';
    
    for (const record of records.slice(0, 10)) {
      const date = new Date(record.created_at).toLocaleDateString('ru-RU');
      message += `📅 *${date}*\n`;
      message += `📋 ${record.analysis_type || 'Анализ'}\n`;
      
      if (record.extracted_data) {
        const data = record.extracted_data;
        const abnormalParams = Object.entries(data)
          .filter(([name, param]) => param.status !== 'норма')
          .slice(0, 3);
        
        if (abnormalParams.length > 0) {
          message += `⚠️ Отклонения: ${abnormalParams.map(([name, param]) => `${name}: ${param.value} ${param.unit}`).join(', ')}\n`;
        } else {
          message += `✅ Все показатели в норме\n`;
        }
      }
      
      message += '\n';
    }
    
    await bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
  } catch (error) {
    logger.error('Ошибка команды /analyses:', error);
    await bot.sendMessage(msg.chat.id, '❌ Ошибка при получении анализов.');
  }
});

// Команда консультации
bot.onText(/\/consultation/, async (msg) => {
  try {
    const chatId = msg.chat.id;
    userStates.set(chatId, { state: 'waiting_question' });
    
    await bot.sendMessage(chatId, '❓ Опишите ваш вопрос или проблему. Я постараюсь помочь!');
  } catch (error) {
    logger.error('Ошибка команды /consultation:', error);
  }
});

// Команда оценки здоровья
bot.onText(/\/health/, async (msg) => {
  try {
    const chatId = msg.chat.id;
    const user = await db.getUserByTelegramId(msg.from.id);
    const records = await db.getUserMedicalRecords(user.id);
    
    if (records.length === 0) {
      await bot.sendMessage(chatId, '📊 Для оценки здоровья загрузите хотя бы один анализ.');
      return;
    }
    
    // Анализ последних записей
    const recentRecords = records.slice(0, 5);
    const healthStatus = analyzeOverallHealth(recentRecords);
    
    const healthMessage = formatHealthStatus(healthStatus);
    await bot.sendMessage(chatId, healthMessage, { parse_mode: 'Markdown' });
  } catch (error) {
    logger.error('Ошибка команды /health:', error);
    await bot.sendMessage(msg.chat.id, '❌ Ошибка при оценке здоровья.');
  }
});

// Обработка текстовых сообщений
bot.on('message', async (msg) => {
  try {
    const chatId = msg.chat.id;
    const text = msg.text;
    
    if (!text || text.startsWith('/')) return;
    
    const userState = userStates.get(chatId);
    
    if (userState && userState.state === 'waiting_question') {
      // Обработка вопроса пользователя
      userStates.delete(chatId);
      
      await bot.sendMessage(chatId, '🤔 Анализирую ваш вопрос...');
      
      const answer = await generateConsultationAnswer(text, msg.from.id);
      await bot.sendMessage(chatId, answer, { parse_mode: 'Markdown' });
      
      // Сохранение консультации
      const user = await db.getUserByTelegramId(msg.from.id);
      await db.saveConsultation(user.id, text, answer, {});
    } else {
      // Общий ответ
      await bot.sendMessage(chatId, '💬 Отправьте мне PDF файл с анализами или используйте команду /consultation для консультации.');
    }
  } catch (error) {
    logger.error('Ошибка обработки сообщения:', error);
    await bot.sendMessage(msg.chat.id, '❌ Произошла ошибка. Попробуйте позже.');
  }
});

// Вспомогательные функции
function formatAnalysisResponse(analysis) {
  let message = `📊 *Результаты анализа*\n\n`;
  message += `📋 *Тип:* ${analysis.analysisType}\n`;
  if (analysis.date) message += `📅 *Дата:* ${analysis.date}\n`;
  message += `\n`;
  
  // Параметры
  if (Object.keys(analysis.parameters).length > 0) {
    message += `📈 *Показатели:*\n`;
    for (const [name, param] of Object.entries(analysis.parameters)) {
      const status = param.status === 'норма' ? '✅' : param.status === 'высокий' ? '⚠️' : '🔻';
      message += `${status} ${name}: ${param.value} ${param.unit}\n`;
    }
    message += `\n`;
  }
  
  // Статус здоровья
  message += `🏥 *Общее состояние:* ${analysis.healthAnalysis.overallStatus}\n`;
  
  if (analysis.healthAnalysis.concerns.length > 0) {
    message += `\n⚠️ *Обратите внимание:*\n`;
    analysis.healthAnalysis.concerns.forEach(concern => {
      message += `• ${concern}\n`;
    });
  }
  
  if (analysis.recommendations.length > 0) {
    message += `\n💡 *Рекомендации:*\n`;
    analysis.recommendations.slice(0, 5).forEach(rec => {
      message += `• ${rec}\n`;
    });
  }
  
  return message;
}

function analyzeOverallHealth(records) {
  const concerns = [];
  const recommendations = [];
  let overallStatus = 'хорошее';
  
  for (const record of records) {
    if (record.extracted_data) {
      const data = record.extracted_data;
      
      // Анализ по параметрам
      Object.entries(data).forEach(([name, param]) => {
        if (param.status === 'высокий') {
          if (name.includes('Глюкоза') && !concerns.includes('Повышенный сахар')) {
            concerns.push('Повышенный сахар');
            recommendations.push('Консультация эндокринолога');
          }
          if (name.includes('Холестерин') && !concerns.includes('Повышенный холестерин')) {
            concerns.push('Повышенный холестерин');
            recommendations.push('Диета с ограничением жиров');
          }
          if ((name.includes('АЛТ') || name.includes('АСТ')) && !concerns.includes('Проблемы с печенью')) {
            concerns.push('Проблемы с печенью');
            recommendations.push('Консультация гастроэнтеролога');
          }
        }
      });
    }
  }
  
  if (concerns.length > 2) {
    overallStatus = 'требует внимания';
  } else if (concerns.length > 0) {
    overallStatus = 'удовлетворительное';
  }
  
  return { overallStatus, concerns, recommendations };
}

function formatHealthStatus(healthStatus) {
  let message = `🏥 *Оценка состояния здоровья*\n\n`;
  message += `📊 *Общий статус:* ${healthStatus.overallStatus}\n\n`;
  
  if (healthStatus.concerns.length > 0) {
    message += `⚠️ *Выявленные проблемы:*\n`;
    healthStatus.concerns.forEach(concern => {
      message += `• ${concern}\n`;
    });
    message += `\n`;
  }
  
  if (healthStatus.recommendations.length > 0) {
    message += `💡 *Рекомендации:*\n`;
    healthStatus.recommendations.forEach(rec => {
      message += `• ${rec}\n`;
    });
  }
  
  return message;
}

async function generateConsultationAnswer(question, userId) {
  // Здесь можно интегрировать с OpenAI для более умных ответов
  const user = await db.getUserByTelegramId(userId);
  const records = await db.getUserMedicalRecords(user.id);
  
  let answer = `🤔 *Ответ на ваш вопрос:*\n\n`;
  
  // Простые ответы на частые вопросы
  if (question.toLowerCase().includes('сахар') || question.toLowerCase().includes('глюкоз')) {
    answer += `📊 *О сахаре крови:*\n`;
    answer += `• Норма натощак: 3.3-5.5 ммоль/л\n`;
    answer += `• При повышении - консультация эндокринолога\n`;
    answer += `• Контроль питания и физическая активность\n`;
  } else if (question.toLowerCase().includes('холестерин')) {
    answer += `📊 *О холестерине:*\n`;
    answer += `• Общий холестерин: до 5.2 ммоль/л\n`;
    answer += `• ЛПНП: до 3.3 ммоль/л\n`;
    answer += `• Диета с ограничением жиров\n`;
  } else {
    answer += `💡 *Общие рекомендации:*\n`;
    answer += `• Регулярные обследования\n`;
    answer += `• Здоровый образ жизни\n`;
    answer += `• Консультация с врачом\n`;
  }
  
  answer += `\n⚠️ *Важно:* Это общие рекомендации. Для точной диагностики обратитесь к врачу.`;
  
  return answer;
}

// Webhook endpoint для Render
app.post('/webhook', (req, res) => {
  bot.handleUpdate(req.body);
  res.sendStatus(200);
});

// Инициализация
async function init() {
  try {
    // Инициализация БД
    await db.initDatabase();
    
    // Создание папки для загрузок
    await fs.ensureDir(config.UPLOAD_PATH);
    
    // Настройка webhook для продакшена
    if (isProduction && config.WEBHOOK_URL) {
      await bot.setWebhook(`${config.WEBHOOK_URL}/webhook`);
      console.log('✅ Webhook настроен для продакшена');
    }
    
    console.log('✅ Бот запущен');
    logger.info('Бот успешно запущен');
  } catch (error) {
    console.error('❌ Ошибка запуска бота:', error);
    logger.error('Ошибка запуска бота:', error);
  }
}

// Запуск сервера для Render
const PORT = process.env.PORT || 3000;

if (require.main === module) {
  init().then(() => {
    if (isProduction) {
      app.listen(PORT, () => {
        console.log(`🚀 Сервер запущен на порту ${PORT}`);
      });
    }
  });
}

module.exports = { bot, app }; 