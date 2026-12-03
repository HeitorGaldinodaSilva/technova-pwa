require('dotenv').config();
const bcrypt = require('bcrypt');
const db = require('./db');

async function resetar() {
    const novasenha = await bcrypt.hash('123456', 10);
    db.query(
        'UPDATE users SET password_hash = ? WHERE user_id = 3',
        [novasenha],
        (err, r) => {
            console.log('Senha atualizada:', r);
            process.exit();
        }
    );
}

resetar();