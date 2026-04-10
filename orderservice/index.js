require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

const PORT = process.env.PORT || 4003;
const MONGO_URL =
    process.env.MONGO_URL ||
    'mongodb+srv://trvictor2512:JMFFqg5yquRuw4GE@cluster0.5ax6vp8.mongodb.net/';
const DB_NAME = process.env.DB_NAME || 'dbfood';

const USER_SERVICE_URL = process.env.USER_SERVICE_URL || 'http://localhost:4001';
const FOOD_SERVICE_URL = process.env.FOOD_SERVICE_URL || 'http://localhost:4002';

app.use(cors());
app.use(express.json());

const orderSchema = new mongoose.Schema(
    {
        userId: { type: String, required: true },
        userName: { type: String, required: true },
        items: [
            {
                foodId: { type: String, required: true },
                foodName: { type: String, required: true },
                price: { type: Number, required: true },
                quantity: { type: Number, required: true, min: 1 },
                subTotal: { type: Number, required: true }
            }
        ],
        totalAmount: { type: Number, required: true },
        status: {
            type: String,
            enum: ['PENDING_PAYMENT', 'PAID', 'COD_PENDING', 'COMPLETED', 'CANCELLED'],
            default: 'PENDING_PAYMENT'
        },
        paymentMethod: { type: String, enum: ['COD', 'Banking', null], default: null }
    },
    { timestamps: true }
);

const Order = mongoose.model('Order', orderSchema);

app.get('/health', (_req, res) => {
    res.json({ service: 'orderservice', status: 'ok' });
});

app.get('/orders', async (req, res) => {
    try {
        const { userId } = req.query;
        const query = userId ? { userId } : {};
        const orders = await Order.find(query).sort({ createdAt: -1 });
        return res.json(orders);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.get('/orders/:id', async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }
        return res.json(order);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/orders', async (req, res) => {
    try {
        const { userId, items } = req.body;

        if (!userId || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'userId and items are required' });
        }

        const userResponse = await fetch(`${USER_SERVICE_URL}/users/${userId}`);
        if (!userResponse.ok) {
            return res.status(400).json({ message: 'Invalid user' });
        }
        const user = await userResponse.json();

        const normalizedItems = [];
        let totalAmount = 0;

        for (const item of items) {
            if (!item.foodId || !item.quantity || item.quantity <= 0) {
                return res.status(400).json({ message: 'Invalid cart item payload' });
            }

            const foodResponse = await fetch(`${FOOD_SERVICE_URL}/foods/${item.foodId}`);
            if (!foodResponse.ok) {
                return res.status(400).json({ message: `Food ${item.foodId} not found` });
            }

            const food = await foodResponse.json();
            if (!food.isAvailable) {
                return res.status(400).json({ message: `Food ${food.name} is not available` });
            }

            const subTotal = Number(food.price) * Number(item.quantity);
            totalAmount += subTotal;

            normalizedItems.push({
                foodId: food._id,
                foodName: food.name,
                price: Number(food.price),
                quantity: Number(item.quantity),
                subTotal
            });
        }

        const order = await Order.create({
            userId,
            userName: user.name,
            items: normalizedItems,
            totalAmount,
            status: 'PENDING_PAYMENT'
        });

        return res.status(201).json({ message: 'Order created successfully', order });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.put('/orders/:id/status', async (req, res) => {
    try {
        const { status, paymentMethod } = req.body;
        if (!status) {
            return res.status(400).json({ message: 'status is required' });
        }

        const order = await Order.findByIdAndUpdate(
            req.params.id,
            { status, paymentMethod: paymentMethod || null },
            { new: true, runValidators: true }
        );

        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        return res.json({ message: 'Order status updated', order });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

mongoose
    .connect(MONGO_URL, { dbName: DB_NAME })
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Order Service running on port ${PORT}`);
        });
    })
    .catch((error) => {
        console.error('Order Service start failed:', error.message);
        process.exit(1);
    });
