require('dotenv').config();

module.exports = {
  // Telegram Bot Configuration
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  ADMIN_USER_ID: process.env.ADMIN_USER_ID,
  
  // Database Configuration
  DATABASE_URL: process.env.DATABASE_URL,
  
  // Webhook Configuration
  WEBHOOK_URL: process.env.WEBHOOK_URL,
  
  // OpenAI Configuration (для анализа анализов)
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  
  // Medical Analysis Settings
  UPLOAD_PATH: process.env.NODE_ENV === 'production' ? '/tmp/uploads' : './uploads',
  MAX_FILE_SIZE: 10 * 1024 * 1024, // 10MB
  
  // Medical Reference Data
  NORMAL_RANGES: {
    // Общий анализ крови
    'Гемоглобин': { min: 120, max: 160, unit: 'г/л' },
    'Эритроциты': { min: 3.8, max: 5.5, unit: '10^12/л' },
    'Лейкоциты': { min: 4.0, max: 9.0, unit: '10^9/л' },
    'Тромбоциты': { min: 180, max: 320, unit: '10^9/л' },
    'СОЭ': { min: 2, max: 15, unit: 'мм/ч' },
    
    // Биохимия
    'Глюкоза': { min: 3.3, max: 5.5, unit: 'ммоль/л' },
    'Креатинин': { min: 53, max: 97, unit: 'мкмоль/л' },
    'АЛТ': { min: 7, max: 40, unit: 'Ед/л' },
    'АСТ': { min: 10, max: 40, unit: 'Ед/л' },
    'КФК': { min: 26, max: 140, unit: 'Ед/л' },
    
    // Липидный профиль
    'Общий холестерин': { min: 3.2, max: 5.2, unit: 'ммоль/л' },
    'ЛПНП': { min: 0, max: 3.3, unit: 'ммоль/л' },
    'ЛПВП': { min: 1.03, max: 1.55, unit: 'ммоль/л' },
    'Триглицериды': { min: 0, max: 1.7, unit: 'ммоль/л' }
  },
  
  // Лекарственные препараты и дозировки
  MEDICATIONS: {
    'Метформин': {
      'диабет': { start: 500, max: 2550, unit: 'мг/день' },
      'преддиабет': { start: 500, max: 1700, unit: 'мг/день' }
    },
    'Аторвастатин': {
      'высокий холестерин': { start: 10, max: 80, unit: 'мг/день' }
    },
    'Амлодипин': {
      'гипертония': { start: 2.5, max: 10, unit: 'мг/день' }
    }
  }
}; 