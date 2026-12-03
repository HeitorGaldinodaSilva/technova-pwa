const jwt = require('jsonwebtoken');


function authMiddleware(req, res, next) {
    // JWT (Mobile) — verifica primeiro
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        try {
            const decoded = jwt.verify(token, process.env.SESSION_SECRET);
            // Não sobrescreve req.session, apenas popula req.user
            req.user = { id: decoded.id, email: decoded.email, role: decoded.role };
            return next();
        } catch (err) {
            return res.status(401).json({ msg: 'Token inválido ou expirado.' });
        }
    }

    // Sessão (PWA)
    if (req.session && req.session.user) {
        req.user = req.session.user;
        return next();
    }

    if (req.headers['content-type']?.includes('application/json')) {
        return res.status(401).json({ msg: 'Não autenticado.' });
    }

    return res.redirect('/');
}

function adminOnly(req, res, next) {
    const role = req.user?.role;
    if (role === 'ADMIN') return next();
    if (req.headers['authorization']) return res.status(403).json({ msg: 'Acesso negado.' });
    return res.status(403).send('Acesso negado.');
}

function coordinatorOnly(req, res, next) {
    const role = req.user?.role;
    if (role === 'COORDINATOR') return next();
    if (req.headers['authorization']) return res.status(403).json({ msg: 'Acesso negado.' });
    return res.status(403).send('Acesso negado.');
}

function studentOnly(req, res, next) {
    const role = req.user?.role;
    if (role === 'STUDENT') return next();
    if (req.headers['authorization']) return res.status(403).json({ msg: 'Acesso negado.' });
    return res.status(403).send('Acesso negado.');
}

module.exports = {
    authMiddleware,
    adminOnly,
    coordinatorOnly,
    studentOnly
};