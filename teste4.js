require('dotenv').config();
const db = require('./db');

db.query(
    'SELECT submission_id, student_id, activity_title, submission_status FROM submissions WHERE student_id = 1',
    (err, r) => {
        console.log(JSON.stringify(r, null, 2));
        process.exit();
    }
);