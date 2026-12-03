require('dotenv').config();
const db = require('./db');

db.query(
    'SELECT student_id, user_id, nome, email FROM students',
    (err, r) => {
        console.log(JSON.stringify(r, null, 2));
        process.exit();
    }
);