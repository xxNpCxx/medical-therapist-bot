const OpenAI = require('openai');
const config = require('./config');

class OpenAIService {
  constructor() {
    this.openai = new OpenAI({
      apiKey: config.OPENAI_API_KEY,
    });
  }

  // Генерация медицинской консультации
  async generateMedicalConsultation(question, userMedicalHistory = []) {
    try {
      const systemPrompt = `Ты опытный врач-терапевт. Твоя задача - давать медицинские консультации на русском языке.

Правила:
1. Всегда говори на русском языке
2. Будь профессиональным, но понятным
3. Не ставь диагнозы, давай общие рекомендации
4. Всегда советуй обратиться к врачу для точной диагностики
5. Используй эмодзи для лучшего восприятия

Медицинские нормы:
- Глюкоза: 3.3-5.5 ммоль/л
- Общий холестерин: до 5.2 ммоль/л
- АЛТ: 7-40 Ед/л
- АСТ: 10-40 Ед/л
- Гемоглобин: 120-160 г/л

Формат ответа:
- Краткий анализ вопроса
- Общие рекомендации
- Когда обратиться к врачу
- Важные предупреждения`;

      const userPrompt = `Вопрос пациента: ${question}

История анализов пациента: ${this.formatMedicalHistory(userMedicalHistory)}

Дай профессиональный, но понятный ответ на русском языке.`;

      const completion = await this.openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        max_tokens: 500,
        temperature: 0.7,
      });

      return completion.choices[0].message.content;
    } catch (error) {
      console.error('Ошибка OpenAI:', error);
      return this.getFallbackResponse(question);
    }
  }

  // Анализ медицинских данных с помощью AI
  async analyzeMedicalData(extractedData, analysisType) {
    try {
      const systemPrompt = `Ты медицинский эксперт. Проанализируй данные анализов и дай рекомендации.

Правила:
1. Оценивай каждый показатель
2. Выявляй отклонения от нормы
3. Давай конкретные рекомендации
4. Указывай, когда нужна консультация врача
5. Используй русский язык и эмодзи`;

      const userPrompt = `Тип анализа: ${analysisType}

Данные анализов:
${JSON.stringify(extractedData, null, 2)}

Проанализируй эти данные и дай рекомендации.`;

      const completion = await this.openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        max_tokens: 600,
        temperature: 0.5,
      });

      return completion.choices[0].message.content;
    } catch (error) {
      console.error('Ошибка анализа данных:', error);
      return this.getBasicAnalysis(extractedData);
    }
  }

  // Подбор дозировки лекарств
  async suggestMedicationDosage(medication, condition, patientData) {
    try {
      const systemPrompt = `Ты фармацевт-консультант. Помогай с подбором дозировок лекарств.

Правила:
1. Всегда начинай с минимальной дозы
2. Учитывай возраст и состояние пациента
3. Предупреждай о возможных побочных эффектах
4. Советуй консультацию с врачом
5. Используй русский язык`;

      const userPrompt = `Лекарство: ${medication}
Показание: ${condition}
Данные пациента: ${JSON.stringify(patientData, null, 2)}

Подскажи рекомендуемую дозировку и схему приема.`;

      const completion = await this.openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        max_tokens: 400,
        temperature: 0.3,
      });

      return completion.choices[0].message.content;
    } catch (error) {
      console.error('Ошибка подбора дозировки:', error);
      return this.getBasicDosageInfo(medication, condition);
    }
  }

  // Форматирование истории анализов
  formatMedicalHistory(history) {
    if (!history || history.length === 0) {
      return 'История анализов отсутствует';
    }

    return history.map(record => {
      const date = new Date(record.created_at).toLocaleDateString('ru-RU');
      const type = record.analysis_type || 'Анализ';
      const data = record.extracted_data ? 
        Object.entries(record.extracted_data)
          .map(([name, param]) => `${name}: ${param.value} ${param.unit}`)
          .join(', ') : 'Данные не извлечены';
      
      return `${date} - ${type}: ${data}`;
    }).join('\n');
  }

  // Резервный ответ при ошибке OpenAI
  getFallbackResponse(question) {
    const lowerQuestion = question.toLowerCase();
    
    if (lowerQuestion.includes('сахар') || lowerQuestion.includes('глюкоз')) {
      return `📊 *О сахаре крови:*\n\n• Норма натощак: 3.3-5.5 ммоль/л\n• При повышении - консультация эндокринолога\n• Контроль питания и физическая активность\n\n⚠️ *Важно:* Для точной диагностики обратитесь к врачу.`;
    } else if (lowerQuestion.includes('холестерин')) {
      return `📊 *О холестерине:*\n\n• Общий холестерин: до 5.2 ммоль/л\n• ЛПНП: до 3.3 ммоль/л\n• Диета с ограничением жиров\n\n⚠️ *Важно:* Для точной диагностики обратитесь к врачу.`;
    } else {
      return `💡 *Общие рекомендации:*\n\n• Регулярные обследования\n• Здоровый образ жизни\n• Консультация с врачом\n\n⚠️ *Важно:* Для точной диагностики обратитесь к врачу.`;
    }
  }

  // Базовый анализ данных
  getBasicAnalysis(extractedData) {
    const abnormalParams = Object.entries(extractedData)
      .filter(([name, param]) => param.status !== 'норма')
      .map(([name, param]) => `${name}: ${param.value} ${param.unit} (${param.status})`);

    if (abnormalParams.length === 0) {
      return '✅ Все показатели в пределах нормы';
    } else {
      return `⚠️ Отклонения: ${abnormalParams.join(', ')}\n\n💡 Рекомендуется консультация врача.`;
    }
  }

  // Базовая информация о дозировке
  getBasicDosageInfo(medication, condition) {
    const dosages = {
      'Метформин': {
        'диабет': 'Начать с 500 мг/день, постепенно увеличивая до 2550 мг/день',
        'преддиабет': 'Начать с 500 мг/день, максимально 1700 мг/день'
      },
      'Аторвастатин': {
        'высокий холестерин': 'Начать с 10 мг/день, максимально 80 мг/день'
      },
      'Амлодипин': {
        'гипертония': 'Начать с 2.5 мг/день, максимально 10 мг/день'
      }
    };

    const dosage = dosages[medication]?.[condition];
    return dosage ? 
      `💊 *${medication}*\n\n📋 Показание: ${condition}\n💡 Рекомендация: ${dosage}\n\n⚠️ Обязательно проконсультируйтесь с врачом!` :
      `💊 *${medication}*\n\n📋 Показание: ${condition}\n\n⚠️ Для подбора дозировки обратитесь к врачу!`;
  }
}

module.exports = OpenAIService; 