require('dotenv').config();
const db = require('./db');

db.query(
    'SELECT u.user_id, u.email, u.role, s.student_id FROM users u LEFT JOIN students s ON s.user_id = u.user_id WHERE u.role = "STUDENT"',
    (err, r) => {
        console.log(JSON.stringify(r, null, 2));
        process.exit();
    }
);