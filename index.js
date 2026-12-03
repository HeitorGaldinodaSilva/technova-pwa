require('dotenv').config();
const express = require('express');
const path = require('path');
const session = require('express-session');
const multer = require('multer');
const fs = require('fs');

const db = require('./db');
const authRoutes = require('./routes/auth');

const {
    authMiddleware,
    adminOnly,
    coordinatorOnly,
    studentOnly
} = require('./middleware/auth');

const app = express();
const PORTA = Number(process.env.PORT || 3000);
const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

if (!process.env.SESSION_SECRET) {
    console.error('ERRO: SESSION_SECRET não está definido no arquivo .env');
    process.exit(1);
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const baseName = path
            .basename(file.originalname, ext)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 60);
        cb(null, `${Date.now()}-${baseName}${ext}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const isPdf = ext === '.pdf' && file.mimetype === 'application/pdf';
        if (!isPdf) {
            return cb(new Error('Arquivo inválido. Envie somente PDF.'));
        }
        cb(null, true);
    }
});

// =============================
// HELPER: injetar no-cache no HTML
// =============================
function servirHtmlSemCache(res, arquivo) {
    let html = fs.readFileSync(path.join(__dirname, 'public', arquivo), 'utf8');
    html = html.replace('<head>', `<head>
        <meta http-equiv="Cache-Control" content="no-store, no-cache, must-revalidate, max-age=0">
        <meta http-equiv="Pragma" content="no-cache">
        <meta http-equiv="Expires" content="0">`);
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.set('Surrogate-Control', 'no-store');
    res.send(html);
}

// =============================
// ROTA PRINCIPAL (LOGIN)
// =============================
app.get('/', (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// =============================
// ROTA DE SESSÃO (verificação client-side)
// =============================
app.get('/api/session', (req, res) => {
    if (req.session && req.session.user) {
        return res.json({ logado: true, role: req.session.user.role });
    }
    res.json({ logado: false });
});

app.get('/health', async (req, res) => {
    try {
        await queryAsync('SELECT 1 AS ok');
        res.json({ servidor: 'online', banco: 'conectado', horario_servidor: new Date().toISOString() });
    } catch (err) {
        res.status(500).json({ servidor: 'online', banco: 'erro', codigo: err.code || 'ERRO_DB' });
    }
});

app.use('/', authRoutes);

const dsRoutes = require('./routes/datascience');
app.use('/api', dsRoutes);

// =============================
// PAINÉIS — sem cache, sempre do servidor
// =============================
app.get('/adm', authMiddleware, adminOnly, (req, res) => {
    servirHtmlSemCache(res, 'adm.html');
});

app.get('/coordenador', authMiddleware, coordinatorOnly, (req, res) => {
    servirHtmlSemCache(res, 'coordenador.html');
});

app.get('/aluno', authMiddleware, studentOnly, (req, res) => {
    servirHtmlSemCache(res, 'aluno.html');
});

// =============================
// LOGOUT
// =============================
app.get('/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
        res.set('Pragma', 'no-cache');
        res.set('Expires', '0');
        res.redirect('/');
    });
});

// =============================
// ROTAS DO ALUNO
// =============================
app.get('/aluno/overview', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id, horas_adquiridas, curso_id, nome, email FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Perfil de aluno não encontrado.' });

        const student = students[0];
        const course = (await queryAsync('SELECT nome, carga FROM courses WHERE id = ?', [student.curso_id]))[0] || {};

        const atividadesRecentes = await queryAsync(
            `SELECT submission_id, activity_title, category, requested_hours, submission_date, submission_status
             FROM submissions WHERE student_id = ? ORDER BY submission_date DESC LIMIT 5`,
            [student.student_id]
        );

        const progressoCategoria = await queryAsync(
            `SELECT IFNULL(category, 'Sem categoria') AS category,
                    COUNT(*) AS total,
                    SUM(submission_status = 'APPROVED') AS aprovadas
             FROM submissions WHERE student_id = ?
             GROUP BY IFNULL(category, 'Sem categoria')`,
            [student.student_id]
        );

        const horasAdquiridas = student.horas_adquiridas || 0;
        const meta = course.carga || 0;
        const percentual = meta ? Math.min(100, Math.round((horasAdquiridas / meta) * 100)) : 0;

        res.json({
            student_id: student.student_id,
            nome: student.nome || '—',
            email: student.email || '—',
            curso: course.nome || '—',
            horas_adquiridas: horasAdquiridas,
            meta,
            progresso_percentual: percentual,
            atividades_recentes: atividadesRecentes,
            progresso_categoria: progressoCategoria
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar visão geral.' });
    }
});

app.get('/aluno/atividades', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Perfil de aluno não encontrado.' });

        const activities = await queryAsync(
            `SELECT submission_id, activity_title, category, requested_hours, submission_date, submission_status
             FROM submissions WHERE student_id = ? ORDER BY submission_date DESC`,
            [students[0].student_id]
        );
        res.json(activities);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar atividades.' });
    }
});

app.get('/aluno/atividades/:id', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Perfil de aluno não encontrado.' });

        const activity = await queryAsync(
            `SELECT submission_id, activity_title, category, requested_hours, submission_date, submission_status, certificate_file_path
             FROM submissions WHERE submission_id = ? AND student_id = ?`,
            [req.params.id, students[0].student_id]
        );
        if (!activity.length) return res.status(404).json({ msg: 'Atividade não encontrada.' });
        res.json(activity[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar detalhes da atividade.' });
    }
});

app.post('/aluno/atividades', authMiddleware, studentOnly, upload.single('certificate'), async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id, curso_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Perfil de aluno não encontrado.' });

        const { activity_title, category, requested_hours, submission_date } = req.body;
        const certificateFile = req.file;

        if (!activity_title || !category || !requested_hours || !submission_date || !certificateFile) {
            return res.status(400).json({ msg: 'Todos os campos são obrigatórios, incluindo o certificado em PDF.' });
        }

        const student = students[0];
        const sql = `INSERT INTO submissions (student_id, curso_id, activity_title, category, requested_hours, submission_date, certificate_file_path, submission_status)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`;

        db.query(sql, [student.student_id, student.curso_id, activity_title, category, parseInt(requested_hours, 10), submission_date, certificateFile.filename], (err) => {
            if (err) {
                console.error(err);
                return res.status(500).json({ msg: 'Erro ao salvar atividade.' });
            }
            res.json({ msg: 'Atividade enviada com sucesso!' });
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: err.message || 'Erro ao enviar atividade.' });
    }
});

app.put('/aluno/perfil', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const { nome, email } = req.body;

        if (!nome || !email) {
            return res.status(400).json({ msg: 'Nome e email são obrigatórios.' });
        }

        await queryAsync('UPDATE students SET nome = ?, email = ? WHERE user_id = ?', [nome, email, userId]);
        await queryAsync('UPDATE users SET email = ? WHERE user_id = ?', [email, userId]);

        res.json({ msg: 'Perfil atualizado com sucesso!' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao atualizar perfil.' });
    }
});

// =============================
// NOTIFICAÇÕES APAGADAS (arquivo JSON local, sem alterar banco)
// =============================
const NOTIF_DELETED_PATH = path.join(__dirname, 'notificacoes_apagadas.json');

function lerNotifApagadas() {
    try {
        if (fs.existsSync(NOTIF_DELETED_PATH)) {
            return JSON.parse(fs.readFileSync(NOTIF_DELETED_PATH, 'utf8'));
        }
    } catch (e) {}
    return {};
}

function salvarNotifApagadas(dados) {
    try {
        fs.writeFileSync(NOTIF_DELETED_PATH, JSON.stringify(dados), 'utf8');
    } catch (e) {
        console.error('Erro ao salvar notificacoes_apagadas.json:', e);
    }
}

app.get('/aluno/notificacoes/apagadas', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.json([]);
        const studentId = String(students[0].student_id);
        const dados = lerNotifApagadas();
        res.json(dados[studentId] || []);
    } catch (err) {
        res.json([]);
    }
});

app.delete('/aluno/notificacoes/:key', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Aluno não encontrado.' });
        const studentId = String(students[0].student_id);
        const key = req.params.key;
        const dados = lerNotifApagadas();
        if (!dados[studentId]) dados[studentId] = [];
        if (!dados[studentId].includes(key)) dados[studentId].push(key);
        salvarNotifApagadas(dados);
        res.json({ msg: 'Notificação removida.' });
    } catch (err) {
        res.status(500).json({ msg: 'Erro ao remover notificação.' });
    }
});

app.get('/aluno/notificacoes', authMiddleware, studentOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const students = await queryAsync('SELECT student_id FROM students WHERE user_id = ?', [userId]);
        if (!students.length) return res.status(404).json({ msg: 'Perfil de aluno não encontrado.' });

        const studentId = students[0].student_id;
        const submissoes = await queryAsync(
            `SELECT submission_id, activity_title, submission_status, submission_date
             FROM submissions WHERE student_id = ? ORDER BY submission_date DESC`,
            [studentId]
        );

        const dados = lerNotifApagadas();
        const apagadas = new Set(dados[String(studentId)] || []);

        const notificacoes = [];
        submissoes.forEach(s => {
            const titulo = s.activity_title || 'Atividade';

            const keyEnvio = `${s.submission_id}_envio`;
            if (!apagadas.has(keyEnvio)) {
                notificacoes.push({
                    id: keyEnvio,
                    tipo: 'envio',
                    title: 'Atividade enviada',
                    message: `Sua atividade "${titulo}" foi enviada para validação do coordenador.`,
                    date: s.submission_date
                });
            }

            if (s.submission_status === 'APPROVED') {
                const keyAprov = `${s.submission_id}_aprovado`;
                if (!apagadas.has(keyAprov)) {
                    notificacoes.push({
                        id: keyAprov,
                        tipo: 'aprovado',
                        title: 'Atividade aprovada ✓',
                        message: `Sua atividade "${titulo}" foi aprovada pelo coordenador.`,
                        date: s.submission_date
                    });
                }
            }

            if (s.submission_status === 'REJECTED') {
                const keyReprov = `${s.submission_id}_reprovado`;
                if (!apagadas.has(keyReprov)) {
                    notificacoes.push({
                        id: keyReprov,
                        tipo: 'reprovado',
                        title: 'Atividade reprovada',
                        message: `Sua atividade "${titulo}" foi reprovada. Verifique os documentos e reenvie.`,
                        date: s.submission_date
                    });
                }
            }
        });

        notificacoes.sort((a, b) => new Date(b.date) - new Date(a.date));
        res.json(notificacoes);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar notificações.' });
    }
});

// =============================
// NOTIFICAÇÕES DO ADMIN
// =============================
app.get('/admin/notificacoes', authMiddleware, adminOnly, async (req, res) => {
    try {
        const notificacoes = [];

        // Novos coordenadores criados
        const coords = await queryAsync(
            `SELECT c.nome, c.created_at, co.nome AS curso
             FROM coordinators c LEFT JOIN courses co ON co.id = c.curso_id
             ORDER BY c.created_at DESC`
        );
        coords.forEach(c => notificacoes.push({
            tipo: 'coordenador',
            title: 'Novo coordenador criado',
            texto: `O coordenador ${c.nome} foi cadastrado${c.curso ? ' no curso ' + c.curso : ''}.`,
            date: c.created_at
        }));

        // Novos cursos criados
        const cursos = await queryAsync(
            `SELECT nome, carga, created_at FROM courses ORDER BY created_at DESC`
        );
        cursos.forEach(c => notificacoes.push({
            tipo: 'curso',
            title: 'Novo curso criado',
            texto: `O curso "${c.nome}" (${c.carga}h) foi cadastrado.`,
            date: c.created_at
        }));

        // Novas regras criadas
        const regras = await queryAsync(
            `SELECT r.categoria, r.carga_horaria, r.created_at, c.nome AS curso
             FROM regras_atividades r JOIN courses c ON c.id = r.curso_id
             ORDER BY r.created_at DESC`
        );
        regras.forEach(r => notificacoes.push({
            tipo: 'regra',
            title: 'Nova regra estabelecida',
            texto: `Regra "${r.categoria}" (${r.carga_horaria}h) criada para o curso ${r.curso}.`,
            date: r.created_at
        }));

        // Atividades aprovadas (visão geral)
        const aprovadas = await queryAsync(
            `SELECT sub.activity_title, sub.submission_date, s.nome AS aluno
             FROM submissions sub JOIN students s ON s.student_id = sub.student_id
             WHERE sub.submission_status = 'APPROVED'
             ORDER BY sub.submission_date DESC LIMIT 10`
        );
        aprovadas.forEach(a => notificacoes.push({
            tipo: 'aprovado',
            title: 'Atividade aprovada ✓',
            texto: `"${a.activity_title}" de ${a.aluno} foi aprovada.`,
            date: a.submission_date
        }));

        notificacoes.sort((a, b) => new Date(b.date) - new Date(a.date));
        res.json(notificacoes);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar notificações.' });
    }
});

// =============================
// NOTIFICAÇÕES DO COORDENADOR
// =============================
app.get('/coordenador/notificacoes', authMiddleware, coordinatorOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const coordRow = await queryAsync('SELECT curso_id FROM coordinators WHERE user_id=?', [userId]);
        if (!coordRow.length || !coordRow[0].curso_id) return res.json([]);

        const cursoId = coordRow[0].curso_id;
        const notificacoes = [];

        // Atividades pendentes — nova atividade para validar
        const pendentes = await queryAsync(
            `SELECT sub.activity_title, sub.submission_date, s.nome AS aluno
             FROM submissions sub JOIN students s ON s.student_id = sub.student_id
             WHERE sub.curso_id = ? AND sub.submission_status = 'PENDING'
             ORDER BY sub.submission_date DESC`,
            [cursoId]
        );
        pendentes.forEach(p => notificacoes.push({
            tipo: 'pendente',
            title: 'Nova atividade para validar',
            texto: `${p.aluno} enviou "${p.activity_title}" aguardando validação.`,
            date: p.submission_date
        }));

        // Atividades aprovadas
        const aprovadas = await queryAsync(
            `SELECT sub.activity_title, sub.submission_date, s.nome AS aluno
             FROM submissions sub JOIN students s ON s.student_id = sub.student_id
             WHERE sub.curso_id = ? AND sub.submission_status = 'APPROVED'
             ORDER BY sub.submission_date DESC`,
            [cursoId]
        );
        aprovadas.forEach(a => notificacoes.push({
            tipo: 'aprovado',
            title: 'Atividade aprovada ✓',
            texto: `Você aprovou "${a.activity_title}" de ${a.aluno}.`,
            date: a.submission_date
        }));

        // Atividades reprovadas
        const reprovadas = await queryAsync(
            `SELECT sub.activity_title, sub.submission_date, s.nome AS aluno
             FROM submissions sub JOIN students s ON s.student_id = sub.student_id
             WHERE sub.curso_id = ? AND sub.submission_status = 'REJECTED'
             ORDER BY sub.submission_date DESC`,
            [cursoId]
        );
        reprovadas.forEach(r => notificacoes.push({
            tipo: 'reprovado',
            title: 'Atividade reprovada',
            texto: `Você reprovou "${r.activity_title}" de ${r.aluno}.`,
            date: r.submission_date
        }));

        // Novos alunos criados
        const alunos = await queryAsync(
            `SELECT nome, created_at FROM students WHERE curso_id = ? ORDER BY created_at DESC`,
            [cursoId]
        );
        alunos.forEach(a => notificacoes.push({
            tipo: 'aluno',
            title: 'Novo aluno cadastrado',
            texto: `O aluno ${a.nome} foi cadastrado no seu curso.`,
            date: a.created_at
        }));

        notificacoes.sort((a, b) => new Date(b.date) - new Date(a.date));
        res.json(notificacoes);
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao carregar notificações.' });
    }
});

// =============================
// CRUD COORDENADORES
// =============================
app.post('/cadastrar-coordenador', authMiddleware, adminOnly, async (req, res) => {
    const { nome, email, senha } = req.body;
    const curso_id = parseInt(req.body.curso_id);
    if (!nome || !email || !senha || isNaN(curso_id)) return res.status(400).json({ msg: 'Preencha todos os campos!' });

    try {
        const bcrypt = require('bcrypt');
        const hashedSenha = await bcrypt.hash(senha, 10);
        db.query(`INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'COORDINATOR')`, [email, hashedSenha], (err, resultUser) => {
            if (err) return res.status(500).json({ msg: 'Erro ao salvar no banco.' });
            db.query(`INSERT INTO coordinators (user_id, nome, email, curso_id) VALUES (?, ?, ?, ?)`, [resultUser.insertId, nome, email, curso_id], (err2) => {
                if (err2) return res.status(500).json({ msg: 'Erro ao salvar perfil.' });
                res.status(201).json({ msg: 'Coordenador cadastrado com sucesso!' });
            });
        });
    } catch (error) {
        res.status(500).json({ msg: 'Erro interno no servidor.' });
    }
});

app.get('/coordenadores', authMiddleware, adminOnly, (req, res) => {
    db.query(`SELECT c.id, c.nome, c.email, co.nome AS curso FROM coordinators c LEFT JOIN courses co ON co.id = c.curso_id`, (err, results) => {
        if (err) return res.status(500).json(err);
        res.json(results);
    });
});

app.delete('/coordenadores/:id', authMiddleware, adminOnly, (req, res) => {
    db.query('SELECT user_id FROM coordinators WHERE id = ?', [req.params.id], (err, results) => {
        if (err || !results.length) return res.status(404).json({ msg: 'Coordenador não encontrado.' });
        const userId = results[0].user_id;
        db.query('DELETE FROM coordinators WHERE id = ?', [req.params.id], (err2) => {
            if (err2) return res.status(500).json(err2);
            db.query('DELETE FROM users WHERE user_id = ?', [userId], (err3) => {
                if (err3) return res.status(500).json(err3);
                res.json({ msg: 'Coordenador excluído com sucesso!' });
            });
        });
    });
});

// =============================
// CRUD CURSOS
// =============================
app.post('/cursos', authMiddleware, adminOnly, (req, res) => {
    const { nome, carga } = req.body;
    if (!nome || !carga) return res.status(400).json({ msg: 'Preencha todos os campos!' });
    db.query(`INSERT INTO courses (nome, carga) VALUES (?, ?)`, [nome, carga], (err) => {
        if (err) return res.status(500).json({ msg: 'Erro ao salvar curso.' });
        res.status(201).json({ msg: 'Curso cadastrado com sucesso!' });
    });
});

app.get('/cursos', authMiddleware, (req, res) => {
    db.query(`SELECT id, nome, carga FROM courses`, (err, results) => {
        if (err) return res.status(500).json(err);
        res.json(results);
    });
});

app.put('/cursos/:id', authMiddleware, adminOnly, (req, res) => {
    const { nome, carga } = req.body;
    if (!nome || !carga) return res.status(400).json({ msg: 'Preencha todos os campos!' });
    db.query('UPDATE courses SET nome=?, carga=? WHERE id=?', [nome, parseInt(carga), req.params.id], (err) => {
        if (err) return res.status(500).json(err);
        res.json({ msg: 'Curso atualizado com sucesso!' });
    });
});

app.delete('/cursos/:id', authMiddleware, adminOnly, (req, res) => {
    db.query('DELETE FROM courses WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json(err);
        res.json({ msg: 'Curso excluído com sucesso!' });
    });
});

// =============================
// CRUD REGRAS
// =============================
app.post('/regras', authMiddleware, adminOnly, (req, res) => {
    const { curso_id, categoria, carga_horaria } = req.body;
    if (!curso_id || !categoria || !carga_horaria) return res.status(400).json({ msg: 'Preencha todos os campos!' });
    db.query(`INSERT INTO regras_atividades (curso_id, categoria, carga_horaria) VALUES (?, ?, ?)`, [curso_id, categoria, carga_horaria], (err) => {
        if (err) return res.status(500).json({ msg: 'Erro ao salvar regra.' });
        res.status(201).json({ msg: 'Regra cadastrada com sucesso!' });
    });
});

app.get('/regras', authMiddleware, adminOnly, (req, res) => {
    db.query(`SELECT r.id, c.nome AS nome_curso, r.categoria, r.carga_horaria FROM regras_atividades r JOIN courses c ON c.id = r.curso_id`, (err, results) => {
        if (err) return res.status(500).json(err);
        res.json(results);
    });
});

app.delete('/regras/:id', authMiddleware, adminOnly, (req, res) => {
    db.query('DELETE FROM regras_atividades WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.status(500).json(err);
        res.json({ msg: 'Regra excluída com sucesso!' });
    });
});

// =============================
// USUÁRIOS E RELATÓRIOS
// =============================
function queryAsync(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.query(sql, params, (err, results) => {
            if (err) return reject(err);
            resolve(results);
        });
    });
}

app.get('/usuarios', authMiddleware, adminOnly, (req, res) => {
    const search = req.query.search ? `%${req.query.search.trim()}%` : null;
    const filterSqlCoordenador = search ? `WHERE (c.nome LIKE ? OR c.email LIKE ? OR co.nome LIKE ? OR u.role LIKE ?)` : '';
    const filterSqlAluno = search ? `WHERE (s.nome LIKE ? OR s.email LIKE ? OR co.nome LIKE ? OR u.role LIKE ?)` : '';
    const sql = `
        SELECT u.user_id AS id, c.nome, c.email, u.role, co.nome AS curso, 'Coordenador' AS tipo
        FROM coordinators c JOIN users u ON u.user_id = c.user_id LEFT JOIN courses co ON co.id = c.curso_id ${filterSqlCoordenador}
        UNION ALL
        SELECT u.user_id AS id, s.nome, s.email, u.role, co.nome AS curso, 'Aluno' AS tipo
        FROM students s JOIN users u ON u.user_id = s.user_id LEFT JOIN courses co ON co.id = s.curso_id ${filterSqlAluno}
        ORDER BY tipo DESC, nome`;
    const params = search ? [search, search, search, search, search, search, search, search] : [];
    db.query(sql, params, (err, results) => {
        if (err) return res.status(500).json({ msg: 'Erro ao buscar usuários.' });
        res.json(results);
    });
});

app.get('/relatorios', authMiddleware, adminOnly, async (req, res) => {
    try {
        const totalAlunos        = (await queryAsync('SELECT COUNT(*) AS v FROM students'))[0].v || 0;
        const totalCoordenadores = (await queryAsync('SELECT COUNT(*) AS v FROM coordinators'))[0].v || 0;
        const totalCursos        = (await queryAsync('SELECT COUNT(*) AS v FROM courses'))[0].v || 0;
        const totalAtividades    = (await queryAsync('SELECT COUNT(*) AS v FROM submissions'))[0].v || 0;
        const horasAcumuladas    = (await queryAsync('SELECT COALESCE(SUM(horas_adquiridas),0) AS v FROM students'))[0].v || 0;
        const totalAprovadas     = (await queryAsync("SELECT COUNT(*) AS v FROM submissions WHERE submission_status='APPROVED'"))[0].v || 0;
        const taxaAprovacao      = totalAtividades ? Math.round((totalAprovadas / totalAtividades) * 100) : 0;

        const resumo = { total_alunos: totalAlunos, total_coordenadores: totalCoordenadores, total_cursos: totalCursos, total_atividades: totalAtividades, horas_acumuladas: horasAcumuladas, taxa_aprovacao: taxaAprovacao };

        const totalPendentes  = (await queryAsync("SELECT COUNT(*) AS v FROM submissions WHERE submission_status='PENDING'"))[0].v || 0;
        const totalReprovadas = (await queryAsync("SELECT COUNT(*) AS v FROM submissions WHERE submission_status='REJECTED'"))[0].v || 0;
        const distStatus = { aprovadas: totalAprovadas, pendentes: totalPendentes, reprovadas: totalReprovadas };

        const porCurso = await queryAsync(`
            SELECT c.nome AS curso, COUNT(s.submission_id) AS enviadas,
                   SUM(s.submission_status='APPROVED') AS aprovadas, SUM(s.submission_status='REJECTED') AS reprovadas,
                   COUNT(DISTINCT st.student_id) AS alunos
            FROM courses c LEFT JOIN submissions s ON s.curso_id = c.id LEFT JOIN students st ON st.curso_id = c.id
            GROUP BY c.id, c.nome ORDER BY enviadas DESC`);

        const cursoId = req.query.curso_id;
        let cursoDetalhe = null;
        let progresso = [];

        if (cursoId) {
            const alunosCurso = (await queryAsync('SELECT COUNT(*) AS v FROM students WHERE curso_id=?', [cursoId]))[0].v || 0;
            const enviadas    = (await queryAsync('SELECT COUNT(*) AS v FROM submissions WHERE curso_id=?', [cursoId]))[0].v || 0;
            const aprovadas   = (await queryAsync("SELECT COUNT(*) AS v FROM submissions WHERE curso_id=? AND submission_status='APPROVED'", [cursoId]))[0].v || 0;
            const reprovadas  = (await queryAsync("SELECT COUNT(*) AS v FROM submissions WHERE curso_id=? AND submission_status='REJECTED'", [cursoId]))[0].v || 0;
            cursoDetalhe = { alunos: alunosCurso, enviadas, aprovadas, reprovadas };

            const alunos = await queryAsync('SELECT s.nome, s.horas_adquiridas, c.carga AS meta FROM students s JOIN courses c ON c.id=s.curso_id WHERE s.curso_id=?', [cursoId]);
            progresso = alunos.map(item => {
                const horas = item.horas_adquiridas || 0;
                const meta = item.meta || 0;
                return { nome: item.nome, horas_adquiridas: horas, meta, porcentagem: meta ? Math.min(100, Math.round((horas / meta) * 100)) : 0 };
            });
        }

        res.json({ resumo, cursoDetalhe, progresso, distStatus, porCurso });
    } catch (err) {
        console.error(err);
        res.status(500).json({ msg: 'Erro ao gerar relatório.' });
    }
});

app.get('/metricas', authMiddleware, coordinatorOnly, async (req, res) => {
    try {
        const userId = req.user?.id || req.session?.user?.id;
        const cursoRow = await queryAsync(`SELECT c.curso_id, co.nome AS curso_nome FROM coordinators c LEFT JOIN courses co ON co.id = c.curso_id WHERE c.user_id = ?`, [userId]);
        if (!cursoRow.length || !cursoRow[0].curso_id) return res.json({});

        const cursoId = cursoRow[0].curso_id;
        const cursoNome = cursoRow[0].curso_nome || 'Sem curso';
        const alunos    = (await queryAsync('SELECT COUNT(*) AS quantidade FROM students WHERE curso_id = ?', [cursoId]))[0].quantidade || 0;
        const enviadas  = (await queryAsync('SELECT COUNT(*) AS quantidade FROM submissions WHERE curso_id = ?', [cursoId]))[0].quantidade || 0;
        const aprovadas = (await queryAsync('SELECT COUNT(*) AS quantidade FROM submissions WHERE curso_id = ? AND submission_status = ?', [cursoId, 'APPROVED']))[0].quantidade || 0;
        const aprovacoesPercentual = enviadas ? Math.round((aprovadas / enviadas) * 100) : 0;

        res.json({ curso: cursoNome, alunos, enviadas, aprovadas, aprovacoes_percentual: aprovacoesPercentual });
    } catch (err) {
        res.status(500).json({ msg: 'Erro ao buscar métricas.' });
    }
});

app.get('/metricas-todos', authMiddleware, coordinatorOnly, async (req, res) => {
    try {
        const cursos = await queryAsync('SELECT id, nome FROM courses ORDER BY nome ASC');
        const metricasCursos = await Promise.all(cursos.map(async (curso) => {
            const alunos    = (await queryAsync('SELECT COUNT(*) AS quantidade FROM students WHERE curso_id = ?', [curso.id]))[0].quantidade || 0;
            const enviadas  = (await queryAsync('SELECT COUNT(*) AS quantidade FROM submissions WHERE curso_id = ?', [curso.id]))[0].quantidade || 0;
            const aprovadas = (await queryAsync('SELECT COUNT(*) AS quantidade FROM submissions WHERE curso_id = ? AND submission_status = ?', [curso.id, 'APPROVED']))[0].quantidade || 0;
            const aprovacoesPercentual = enviadas ? Math.round((aprovadas / enviadas) * 100) : 0;
            return { id: curso.id, nome: curso.nome, alunos, enviadas, aprovadas, aprovacoes_percentual: aprovacoesPercentual };
        }));
        res.json(metricasCursos);
    } catch (err) {
        res.status(500).json({ msg: 'Erro ao buscar métricas.' });
    }
});

app.get('/meus-cursos', authMiddleware, coordinatorOnly, (req, res) => {
    const userId = req.user?.id || req.session?.user?.id;
    db.query('SELECT curso_id FROM coordinators WHERE user_id = ?', [userId], (err, rows) => {
        if (err) return res.status(500).json({ msg: 'Erro ao buscar perfil.' });
        if (!rows.length || !rows[0].curso_id) return res.json([]);
        db.query('SELECT id, nome, carga FROM courses WHERE id = ?', [rows[0].curso_id], (err2, cursos) => {
            if (err2) return res.status(500).json({ msg: 'Erro ao buscar curso.' });
            res.json(cursos);
        });
    });
});

// =============================
// CRUD ALUNOS
// =============================
app.post('/alunos', authMiddleware, coordinatorOnly, async (req, res) => {
    const { nome, email, curso_id, horas_adquiridas } = req.body;
    const senha = req.body.senha || email;
    if (!nome || !email || !curso_id) return res.status(400).json({ msg: 'Preencha todos os campos!' });

    try {
        const bcrypt = require('bcrypt');
        const hashedSenha = await bcrypt.hash(senha, 10);
        db.query(`INSERT INTO users (email, password_hash, role) VALUES (?, ?, 'STUDENT')`, [email, hashedSenha], (err, resultUser) => {
            if (err) return res.status(500).json({ msg: 'Erro ao salvar no banco.' });
            const horas = parseInt(horas_adquiridas) || 0;
            db.query(`INSERT INTO students (user_id, nome, email, curso_id, horas_adquiridas) VALUES (?, ?, ?, ?, ?)`, [resultUser.insertId, nome, email, curso_id, horas], (err2) => {
                if (err2) return res.status(500).json({ msg: 'Erro ao salvar perfil.' });
                res.status(201).json({ msg: 'Aluno cadastrado com sucesso!' });
            });
        });
    } catch (error) {
        res.status(500).json({ msg: 'Erro interno no servidor.' });
    }
});

app.get('/alunos', authMiddleware, coordinatorOnly, (req, res) => {
    const userId = req.user?.id || req.session?.user?.id;
    db.query('SELECT curso_id FROM coordinators WHERE user_id = ?', [userId], (err, rows) => {
        if (err) return res.status(500).json(err);
        if (!rows.length || !rows[0].curso_id) return res.json([]);
        db.query(`SELECT s.student_id AS id, s.nome, s.email, co.nome AS curso, s.horas_adquiridas FROM students s LEFT JOIN courses co ON co.id = s.curso_id WHERE s.curso_id = ?`, [rows[0].curso_id], (err2, results) => {
            if (err2) return res.status(500).json(err2);
            res.json(results);
        });
    });
});

app.delete('/alunos/:id', authMiddleware, coordinatorOnly, (req, res) => {
    db.query('SELECT user_id FROM students WHERE student_id = ?', [req.params.id], (err, results) => {
        if (err || !results.length) return res.status(404).json({ msg: 'Aluno não encontrado.' });
        const userId = results[0].user_id;
        db.query('DELETE FROM students WHERE student_id = ?', [req.params.id], (err2) => {
            if (err2) return res.status(500).json(err2);
            db.query('DELETE FROM users WHERE user_id = ?', [userId], (err3) => {
                if (err3) return res.status(500).json(err3);
                res.json({ msg: 'Aluno excluído com sucesso!' });
            });
        });
    });
});

// =============================
// ATIVIDADES (submissions)
// =============================
app.get('/atividades/pendentes', authMiddleware, coordinatorOnly, (req, res) => {
    const userId = req.user?.id || req.session?.user?.id;
    db.query('SELECT curso_id FROM coordinators WHERE user_id = ?', [userId], (err, rows) => {
        if (err) return res.status(500).json(err);
        if (!rows.length || !rows[0].curso_id) return res.json([]);
        db.query(`SELECT sub.submission_id, s.nome AS aluno, sub.activity_title, sub.submission_date, sub.requested_hours, sub.certificate_file_path FROM submissions sub INNER JOIN students s ON s.student_id = sub.student_id WHERE sub.curso_id = ? AND sub.submission_status = 'PENDING' ORDER BY sub.submission_date DESC`, [rows[0].curso_id], (err2, results) => {
            if (err2) return res.status(500).json(err2);
            res.json(results);
        });
    });
});

app.get('/atividades', authMiddleware, coordinatorOnly, (req, res) => {
    const userId = req.user?.id || req.session?.user?.id;
    db.query('SELECT curso_id FROM coordinators WHERE user_id = ?', [userId], (err, rows) => {
        if (err) return res.status(500).json(err);
        if (!rows.length || !rows[0].curso_id) return res.json([]);
        db.query(`SELECT sub.submission_id, s.nome AS aluno, sub.activity_title, sub.submission_status, sub.submission_date, sub.requested_hours, sub.certificate_file_path FROM submissions sub INNER JOIN students s ON s.student_id = sub.student_id WHERE sub.curso_id = ? ORDER BY sub.submission_date DESC`, [rows[0].curso_id], (err2, results) => {
            if (err2) return res.status(500).json(err2);
            res.json(results);
        });
    });
});

app.patch('/atividades/:id/status', authMiddleware, coordinatorOnly, (req, res) => {
    const { status } = req.body;
    if (!['APPROVED', 'REJECTED'].includes(status)) return res.status(400).json({ msg: 'Status inválido.' });

    db.query(`SELECT submission_status, requested_hours, student_id, approved_hours FROM submissions WHERE submission_id = ?`, [req.params.id], (err, rows) => {
        if (err) return res.status(500).json(err);
        if (!rows.length) return res.status(404).json({ msg: 'Atividade não encontrada.' });

        const { submission_status: currentStatus, requested_hours: horas, approved_hours: approvedHours, student_id: studentId } = rows[0];
        const needsUpdate = status === 'APPROVED' && currentStatus !== 'APPROVED';
        const needsRevert = status === 'REJECTED' && currentStatus === 'APPROVED';

        const updateSubmission = () => {
            db.query(`UPDATE submissions SET submission_status = ?, approved_hours = ? WHERE submission_id = ?`, [status, status === 'APPROVED' ? horas : null, req.params.id], (err2) => {
                if (err2) return res.status(500).json(err2);
                res.json({ msg: 'Status atualizado com sucesso!' });
            });
        };

        if (needsUpdate) {
            db.query('UPDATE students SET horas_adquiridas = horas_adquiridas + ? WHERE student_id = ?', [horas, studentId], (err3) => {
                if (err3) return res.status(500).json(err3);
                updateSubmission();
            });
        } else if (needsRevert) {
            db.query('UPDATE students SET horas_adquiridas = GREATEST(horas_adquiridas - ?, 0) WHERE student_id = ?', [approvedHours, studentId], (err3) => {
                if (err3) return res.status(500).json(err3);
                updateSubmission();
            });
        } else {
            updateSubmission();
        }
    });
});

// =============================
// ERROR HANDLER
// =============================
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message?.includes('Arquivo inválido')) {
        return res.status(400).json({ msg: err.message });
    }
    return next(err);
});

app.listen(PORTA, () => {
    console.log(`Servidor rodando em http://localhost:${PORTA}`);
});