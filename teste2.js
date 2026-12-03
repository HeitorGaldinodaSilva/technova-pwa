require('dotenv').config();
const db = require('./db');

db.query(
    'SELECT * FROM submissions WHERE student_id = 1',
    (err, r) => {
        console.log('Submissions:', JSON.stringify(r, null, 2));
        process.exit();
    }
);