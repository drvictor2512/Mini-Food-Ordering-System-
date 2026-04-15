require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

const PORT = process.env.PORT || 8082;
const MONGO_URL =
    process.env.MONGO_URL ||
    'mongodb+srv://trvictor2512:JMFFqg5yquRuw4GE@cluster0.5ax6vp8.mongodb.net/';
const DB_NAME = process.env.DB_NAME || 'dbfood';

app.use(cors());
app.use(express.json());

const foodSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        description: { type: String, default: '' },
        category: { type: String, default: 'Khac' },
        image: { type: String, default: '🍽️' },
        price: { type: Number, required: true, min: 0 },
        imageUrl: { type: String, default: '' },
        isAvailable: { type: Boolean, default: true }
    },
    { timestamps: true }
);

const Food = mongoose.model('Food', foodSchema);

const seedFoods = [
    {
        name: 'Com ga xoi mo',
        description: 'Com ga gion, sot ngot thanh',
        category: 'Com',
        image: '🍗',
        price: 45000,
        imageUrl: 'https://images.unsplash.com/photo-1512058564366-18510be2db19'
    },
    {
        name: 'Pho bo tai',
        description: 'Nuoc dung bo dam vi, banh pho tuoi',
        category: 'Pho',
        image: '🍜',
        price: 55000,
        imageUrl: 'https://images.unsplash.com/photo-1582878826629-29b7ad1cdc43'
    },
    {
        name: 'Bun cha Ha Noi',
        description: 'Cha nuong than, nuoc cham chua ngot',
        category: 'Bun',
        image: '🍲',
        price: 50000,
        imageUrl: 'https://images.unsplash.com/photo-1551183053-bf91a1d81141'
    }
];

function toFoodDTO(foodDoc) {
    const food = foodDoc.toObject ? foodDoc.toObject() : foodDoc;
    return {
        id: food._id?.toString() || food.id,
        name: food.name,
        description: food.description || '',
        category: food.category || 'Khac',
        image: food.image || '🍽️',
        price: Number(food.price),
        imageUrl: food.imageUrl || '',
        isAvailable: food.isAvailable !== false,
        createdAt: food.createdAt,
        updatedAt: food.updatedAt
    };
}

app.get('/health', (_req, res) => {
    res.json({ service: 'foodservice', status: 'ok' });
});

app.get('/foods', async (_req, res) => {
    try {
        const foods = await Food.find().sort({ createdAt: -1 });
        return res.json({
            data: foods.map(toFoodDTO),
            foods
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.get('/foods/:id', async (req, res) => {
    try {
        const food = await Food.findById(req.params.id);
        if (!food) {
            return res.status(404).json({ message: 'Food not found' });
        }
        return res.json({
            data: toFoodDTO(food),
            food
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/foods', async (req, res) => {
    try {
        const { name, description, category, image, price, imageUrl, isAvailable } = req.body;
        if (!name || price === undefined) {
            return res.status(400).json({ message: 'name and price are required' });
        }

        const food = await Food.create({
            name,
            description: description || '',
            category: category || 'Khac',
            image: image || '🍽️',
            price,
            imageUrl: imageUrl || '',
            isAvailable: isAvailable !== false
        });

        return res.status(201).json({
            message: 'Food created',
            data: toFoodDTO(food),
            food
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.put('/foods/:id', async (req, res) => {
    try {
        const { name, description, category, image, price, imageUrl, isAvailable } = req.body;
        const food = await Food.findByIdAndUpdate(
            req.params.id,
            { name, description, category, image, price, imageUrl, isAvailable },
            { new: true, runValidators: true }
        );
        if (!food) {
            return res.status(404).json({ message: 'Food not found' });
        }
        return res.json({
            message: 'Food updated',
            data: toFoodDTO(food),
            food
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.delete('/foods/:id', async (req, res) => {
    try {
        const food = await Food.findByIdAndDelete(req.params.id);
        if (!food) {
            return res.status(404).json({ message: 'Food not found' });
        }
        return res.json({
            message: 'Food deleted',
            data: { id: req.params.id }
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

async function seedIfEmpty() {
    const count = await Food.countDocuments();
    if (count === 0) {
        await Food.insertMany(seedFoods);
        console.log('Food data seeded');
    }

    await Food.updateMany(
        { $or: [{ category: { $exists: false } }, { image: { $exists: false } }] },
        { $set: { category: 'Khac', image: '🍽️' } }
    );
}

mongoose
    .connect(MONGO_URL, { dbName: DB_NAME })
    .then(async () => {
        await seedIfEmpty();
        app.listen(PORT, () => {
            console.log(`Food Service running on port ${PORT}`);
        });
    })
    .catch((error) => {
        console.error('Food Service start failed:', error.message);
        process.exit(1);
    });
