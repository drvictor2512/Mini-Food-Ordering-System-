require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const app = express();

const PORT = process.env.PORT || 8081;
const MONGO_URL =
    process.env.MONGO_URL ||
    'mongodb+srv://trvictor2512:JMFFqg5yquRuw4GE@cluster0.5ax6vp8.mongodb.net/';
const DB_NAME = process.env.DB_NAME || 'dbfood';
const JWT_SECRET = process.env.JWT_SECRET || 'food-internal-secret';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '4h';

app.use(cors());
app.use(express.json());

const userSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, trim: true },
        password: { type: String, required: true },
        role: { type: String, enum: ['USER', 'ADMIN'], default: 'USER' }
    },
    { timestamps: true }
);

const User = mongoose.model('User', userSchema);

async function hashPassword(rawPassword) {
    return bcrypt.hash(rawPassword, 10);
}

function createJwtToken(user) {
    return jwt.sign(
        {
            userId: user._id.toString(),
            email: user.email,
            role: user.role
        },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
}

function sanitizeUser(userDoc) {
    const user = userDoc.toObject ? userDoc.toObject() : userDoc;
    delete user.password;
    return user;
}

function toUserDTO(userDoc) {
    const user = sanitizeUser(userDoc);
    return {
        id: user._id?.toString() || user.id,
        name: user.name,
        email: user.email,
        role: user.role
    };
}

app.get('/health', (_req, res) => {
    res.json({ service: 'userservice', status: 'ok' });
});

app.post('/register', async (req, res) => {
    try {
        const { name, email, password, role } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ message: 'name, email, password are required' });
        }

        const existingUser = await User.findOne({ email: email.toLowerCase() });
        if (existingUser) {
            return res.status(409).json({ message: 'Email already exists' });
        }

        const user = await User.create({
            name,
            email: email.toLowerCase(),
            password: await hashPassword(password),
            role: role === 'ADMIN' ? 'ADMIN' : 'USER'
        });

        return res.status(201).json({
            message: 'Register successful',
            data: toUserDTO(user),
            user: sanitizeUser(user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ message: 'email and password are required' });
        }

        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        const token = createJwtToken(user);

        return res.json({
            message: 'Login successful',
            data: {
                ...toUserDTO(user),
                token
            },
            token,
            user: sanitizeUser(user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.get('/users', async (_req, res) => {
    try {
        const users = await User.find().sort({ createdAt: -1 });
        return res.json({
            data: users.map(toUserDTO),
            users: users.map(sanitizeUser)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.get('/users/:id', async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        return res.json({
            data: toUserDTO(user),
            user: sanitizeUser(user)
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

mongoose
    .connect(MONGO_URL, { dbName: DB_NAME })
    .then(() => {
        app.listen(PORT, () => {
            console.log(`User Service running on port ${PORT}`);
        });
    })
    .catch((error) => {
        console.error('User Service start failed:', error.message);
        process.exit(1);
    });
