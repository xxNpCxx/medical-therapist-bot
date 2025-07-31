const pdfParse = require('pdf-parse');
const fs = require('fs-extra');
const config = require('./config');

class MedicalAnalyzer {
  constructor() {
    this.normalRanges = config.NORMAL_RANGES;
    this.medications = config.MEDICATIONS;
  }

  // Извлечение текста из PDF
  async extractTextFromPDF(filePath) {
    try {
      const dataBuffer = await fs.readFile(filePath);
      const data = await pdfParse(dataBuffer);
      return data.text;
    } catch (error) {
      console.error('Ошибка извлечения текста из PDF:', error);
      throw error;
    }
  }

  // Парсинг медицинских данных
  parseMedicalData(text) {
    const results = {
      analysisType: this.detectAnalysisType(text),
      date: this.extractDate(text),
      parameters: this.extractParameters(text),
      summary: this.generateSummary(text)
    };

    return results;
  }

  // Определение типа анализа
  detectAnalysisType(text) {
    const lowerText = text.toLowerCase();
    
    if (lowerText.includes('общий анализ крови') || lowerText.includes('оак')) {
      return 'Общий анализ крови';
    } else if (lowerText.includes('биохимический') || lowerText.includes('биохимия')) {
      return 'Биохимический анализ';
    } else if (lowerText.includes('липидный профиль') || lowerText.includes('холестерин')) {
      return 'Липидный профиль';
    } else if (lowerText.includes('глюкоза') || lowerText.includes('сахар')) {
      return 'Анализ на глюкозу';
    } else if (lowerText.includes('креатинин') || lowerText.includes('скф')) {
      return 'Анализ функции почек';
    } else if (lowerText.includes('алт') || lowerText.includes('аст')) {
      return 'Печеночные пробы';
    } else {
      return 'Общий анализ';
    }
  }

  // Извлечение даты
  extractDate(text) {
    const dateRegex = /(\d{1,2}[.\-\/]\d{1,2}[.\-\/]\d{2,4})/g;
    const matches = text.match(dateRegex);
    return matches ? matches[0] : null;
  }

  // Извлечение параметров
  extractParameters(text) {
    const parameters = {};
    const lines = text.split('\n');
    
    for (const line of lines) {
      // Поиск параметров с значениями
      const paramMatch = line.match(/([А-Яа-я\s]+):\s*([\d.,]+)\s*([А-Яа-я\/\^]+)/);
      if (paramMatch) {
        const paramName = paramMatch[1].trim();
        const value = parseFloat(paramMatch[2].replace(',', '.'));
        const unit = paramMatch[3].trim();
        
        parameters[paramName] = {
          value: value,
          unit: unit,
          normal: this.checkNormalRange(paramName, value),
          status: this.getParameterStatus(paramName, value)
        };
      }
    }
    
    return parameters;
  }

  // Проверка нормального диапазона
  checkNormalRange(paramName, value) {
    const range = this.normalRanges[paramName];
    if (!range) return null;
    
    return {
      min: range.min,
      max: range.max,
      unit: range.unit,
      isNormal: value >= range.min && value <= range.max,
      deviation: value < range.min ? 'низкий' : value > range.max ? 'высокий' : 'норма'
    };
  }

  // Статус параметра
  getParameterStatus(paramName, value) {
    const range = this.normalRanges[paramName];
    if (!range) return 'неизвестно';
    
    if (value < range.min) return 'низкий';
    if (value > range.max) return 'высокий';
    return 'норма';
  }

  // Генерация краткого резюме
  generateSummary(text) {
    const parameters = this.extractParameters(text);
    const abnormalParams = Object.entries(parameters)
      .filter(([name, data]) => data.status !== 'норма')
      .map(([name, data]) => `${name}: ${data.value} ${data.unit} (${data.status})`);
    
    if (abnormalParams.length === 0) {
      return 'Все показатели в пределах нормы';
    } else {
      return `Отклонения: ${abnormalParams.join(', ')}`;
    }
  }

  // Анализ состояния здоровья
  analyzeHealthStatus(parameters) {
    const analysis = {
      overallStatus: 'хорошее',
      concerns: [],
      recommendations: []
    };

    // Анализ глюкозы
    if (parameters['Глюкоза']) {
      const glucose = parameters['Глюкоза'];
      if (glucose.status === 'высокий') {
        analysis.concerns.push('Повышенный уровень глюкозы');
        analysis.recommendations.push('Консультация эндокринолога');
        analysis.recommendations.push('Контроль питания');
      }
    }

    // Анализ холестерина
    if (parameters['Общий холестерин']) {
      const cholesterol = parameters['Общий холестерин'];
      if (cholesterol.status === 'высокий') {
        analysis.concerns.push('Повышенный холестерин');
        analysis.recommendations.push('Диета с ограничением жиров');
        analysis.recommendations.push('Консультация кардиолога');
      }
    }

    // Анализ печеночных проб
    if (parameters['АЛТ'] || parameters['АСТ']) {
      const alt = parameters['АЛТ'];
      const ast = parameters['АСТ'];
      if ((alt && alt.status === 'высокий') || (ast && ast.status === 'высокий')) {
        analysis.concerns.push('Повышенные печеночные пробы');
        analysis.recommendations.push('Консультация гастроэнтеролога');
        analysis.recommendations.push('Исключить алкоголь');
      }
    }

    // Определение общего статуса
    if (analysis.concerns.length > 2) {
      analysis.overallStatus = 'требует внимания';
    } else if (analysis.concerns.length > 0) {
      analysis.overallStatus = 'удовлетворительное';
    }

    return analysis;
  }

  // Подбор дозировки лекарств
  suggestMedicationDosage(condition, medicationName) {
    const medication = this.medications[medicationName];
    if (!medication || !medication[condition]) {
      return null;
    }

    const dosage = medication[condition];
    return {
      medication: medicationName,
      condition: condition,
      startDosage: dosage.start,
      maxDosage: dosage.max,
      unit: dosage.unit,
      recommendation: `Начать с ${dosage.start} ${dosage.unit}, постепенно увеличивая до ${dosage.max} ${dosage.unit} под контролем врача`
    };
  }

  // Полный анализ PDF файла
  async analyzePDF(filePath) {
    try {
      const text = await this.extractTextFromPDF(filePath);
      const parsedData = this.parseMedicalData(text);
      const healthAnalysis = this.analyzeHealthStatus(parsedData.parameters);
      
      return {
        ...parsedData,
        healthAnalysis,
        recommendations: this.generateRecommendations(parsedData.parameters, healthAnalysis)
      };
    } catch (error) {
      console.error('Ошибка анализа PDF:', error);
      throw error;
    }
  }

  // Генерация рекомендаций
  generateRecommendations(parameters, healthAnalysis) {
    const recommendations = [...healthAnalysis.recommendations];

    // Общие рекомендации
    recommendations.push('Регулярные физические упражнения');
    recommendations.push('Сбалансированное питание');
    recommendations.push('Отказ от курения и алкоголя');
    recommendations.push('Контроль артериального давления');

    // Специфические рекомендации
    if (parameters['Глюкоза'] && parameters['Глюкоза'].status === 'высокий') {
      recommendations.push('Ограничение углеводов');
      recommendations.push('Регулярный контроль сахара');
    }

    if (parameters['Общий холестерин'] && parameters['Общий холестерин'].status === 'высокий') {
      recommendations.push('Диета с низким содержанием жиров');
      recommendations.push('Увеличение физической активности');
    }

    return recommendations;
  }
}

module.exports = MedicalAnalyzer; 