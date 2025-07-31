const { Pool } = require('pg');
const config = require('./config');

const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Инициализация базы данных
async function initDatabase() {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        telegram_id BIGINT UNIQUE NOT NULL,
        username VARCHAR(255),
        first_name VARCHAR(255),
        last_name VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS medical_records (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        file_name VARCHAR(255) NOT NULL,
        file_path VARCHAR(500) NOT NULL,
        analysis_type VARCHAR(100),
        analysis_date DATE,
        extracted_data JSONB,
        ai_analysis JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS consultations (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        recommendations JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS medications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER REFERENCES users(id),
        medication_name VARCHAR(255) NOT NULL,
        dosage VARCHAR(100),
        frequency VARCHAR(100),
        start_date DATE,
        end_date DATE,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('✅ База данных инициализирована');
  } catch (error) {
    console.error('❌ Ошибка инициализации БД:', error);
    throw error;
  }
}

// Пользователи
async function createUser(telegramId, username, firstName, lastName) {
  try {
    const result = await pool.query(
      'INSERT INTO users (telegram_id, username, first_name, last_name) VALUES ($1, $2, $3, $4) ON CONFLICT (telegram_id) DO UPDATE SET username = $2, first_name = $3, last_name = $4 RETURNING *',
      [telegramId, username, firstName, lastName]
    );
    return result.rows[0];
  } catch (error) {
    console.error('Ошибка создания пользователя:', error);
    throw error;
  }
}

async function getUserByTelegramId(telegramId) {
  try {
    const result = await pool.query('SELECT * FROM users WHERE telegram_id = $1', [telegramId]);
    return result.rows[0];
  } catch (error) {
    console.error('Ошибка получения пользователя:', error);
    throw error;
  }
}

// Медицинские записи
async function saveMedicalRecord(userId, fileName, filePath, analysisType, analysisDate, extractedData, aiAnalysis) {
  try {
    const result = await pool.query(
      'INSERT INTO medical_records (user_id, file_name, file_path, analysis_type, analysis_date, extracted_data, ai_analysis) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [userId, fileName, filePath, analysisType, analysisDate, extractedData, aiAnalysis]
    );
    return result.rows[0];
  } catch (error) {
    console.error('Ошибка сохранения медицинской записи:', error);
    throw error;
  }
}

async function getUserMedicalRecords(userId) {
  try {
    const result = await pool.query(
      'SELECT * FROM medical_records WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return result.rows;
  } catch (error) {
    console.error('Ошибка получения медицинских записей:', error);
    throw error;
  }
}

// Консультации
async function saveConsultation(userId, question, answer, recommendations) {
  try {
    const result = await pool.query(
      'INSERT INTO consultations (user_id, question, answer, recommendations) VALUES ($1, $2, $3, $4) RETURNING *',
      [userId, question, answer, recommendations]
    );
    return result.rows[0];
  } catch (error) {
    console.error('Ошибка сохранения консультации:', error);
    throw error;
  }
}

async function getUserConsultations(userId, limit = 10) {
  try {
    const result = await pool.query(
      'SELECT * FROM consultations WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [userId, limit]
    );
    return result.rows;
  } catch (error) {
    console.error('Ошибка получения консультаций:', error);
    throw error;
  }
}

// Лекарства
async function saveMedication(userId, medicationName, dosage, frequency, startDate, endDate, notes) {
  try {
    const result = await pool.query(
      'INSERT INTO medications (user_id, medication_name, dosage, frequency, start_date, end_date, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
      [userId, medicationName, dosage, frequency, startDate, endDate, notes]
    );
    return result.rows[0];
  } catch (error) {
    console.error('Ошибка сохранения лекарства:', error);
    throw error;
  }
}

async function getUserMedications(userId) {
  try {
    const result = await pool.query(
      'SELECT * FROM medications WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return result.rows;
  } catch (error) {
    console.error('Ошибка получения лекарств:', error);
    throw error;
  }
}

module.exports = {
  pool,
  initDatabase,
  createUser,
  getUserByTelegramId,
  saveMedicalRecord,
  getUserMedicalRecords,
  saveConsultation,
  getUserConsultations,
  saveMedication,
  getUserMedications
}; 