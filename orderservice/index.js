require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

const PORT = process.env.PORT || 8083;
const MONGO_URL =
    process.env.MONGO_URL ||
    'mongodb+srv://trvictor2512:JMFFqg5yquRuw4GE@cluster0.5ax6vp8.mongodb.net/';
const DB_NAME = process.env.DB_NAME || 'dbfood';

const USER_SERVICE_URL = process.env.USER_SERVICE_URL || 'http://localhost:8081';
const FOOD_SERVICE_URL = process.env.FOOD_SERVICE_URL || 'http://localhost:8082';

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
            enum: ['PENDING', 'PAID', 'CANCELLED', 'PENDING_PAYMENT', 'COD_PENDING', 'COMPLETED'],
            default: 'PENDING'
        },
        paymentMethod: { type: String, enum: ['COD', 'BANKING', 'Banking', null], default: null },
        orderCode: { type: String, required: true }
    },
    { timestamps: true }
);

const Order = mongoose.model('Order', orderSchema);

function normalizePaymentMethod(paymentMethod) {
    if (!paymentMethod) {
        return 'COD';
    }
    const normalized = String(paymentMethod).toUpperCase();
    return normalized === 'BANKING' ? 'BANKING' : 'COD';
}

function normalizeStatus(status) {
    if (!status) {
        return 'PENDING';
    }
    if (status === 'PENDING_PAYMENT' || status === 'COD_PENDING') {
        return 'PENDING';
    }
    return status;
}

function buildOrderCode(orderId) {
    return `OD${String(orderId).slice(-6).toUpperCase()}`;
}

function toOrderDTO(orderDoc) {
    const order = orderDoc.toObject ? orderDoc.toObject() : orderDoc;
    return {
        id: order._id?.toString() || order.id,
        orderCode: order.orderCode || buildOrderCode(order._id || order.id),
        userId: order.userId,
        userName: order.userName,
        paymentMethod: normalizePaymentMethod(order.paymentMethod),
        status: normalizeStatus(order.status),
        totalAmount: Number(order.totalAmount),
        items: (order.items || []).map((item) => ({
            foodId: item.foodId,
            name: item.foodName || item.name,
            price: Number(item.price),
            quantity: Number(item.quantity),
            subtotal: Number(item.subTotal || item.subtotal)
        })),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt
    };
}

function unwrapServicePayload(payload) {
    if (payload && typeof payload === 'object' && payload.data) {
        return payload.data;
    }
    return payload;
}

app.get('/health', (_req, res) => {
    res.json({ service: 'orderservice', status: 'ok' });
});

app.get('/orders', async (req, res) => {
    try {
        const { userId } = req.query;
        const query = userId ? { userId } : {};
        const orders = await Order.find(query).sort({ createdAt: -1 });
        return res.json({
            data: orders.map(toOrderDTO),
            orders
        });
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
        return res.json({
            data: toOrderDTO(order),
            order
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/orders', async (req, res) => {
    try {
        const { userId, items, paymentMethod } = req.body;

        if (!userId || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'userId and items are required' });
        }

        const userResponse = await fetch(`${USER_SERVICE_URL}/users/${userId}`);
        if (!userResponse.ok) {
            return res.status(400).json({ message: 'Invalid user' });
        }
        const userRaw = await userResponse.json();
        const user = unwrapServicePayload(userRaw);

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

            const foodRaw = await foodResponse.json();
            const food = unwrapServicePayload(foodRaw);
            if (!food.isAvailable) {
                return res.status(400).json({ message: `Food ${food.name} is not available` });
            }

            const subTotal = Number(food.price) * Number(item.quantity);
            totalAmount += subTotal;

            normalizedItems.push({
                foodId: food._id || food.id,
                foodName: food.name,
                price: Number(food.price),
                quantity: Number(item.quantity),
                subTotal
            });
        }

        const normalizedPaymentMethod = normalizePaymentMethod(paymentMethod);

        const order = await Order.create({
            userId,
            userName: user.name,
            items: normalizedItems,
            totalAmount,
            paymentMethod: normalizedPaymentMethod,
            status: 'PENDING',
            orderCode: 'PENDING_CODE'
        });

        order.orderCode = buildOrderCode(order._id);
        await order.save();

        return res.status(201).json({
            message: 'Order created successfully',
            data: toOrderDTO(order),
            order
        });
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
            { status: normalizeStatus(status), paymentMethod: normalizePaymentMethod(paymentMethod) },
            { new: true, runValidators: true }
        );

        if (!order) {
            return res.status(404).json({ message: 'Order not found' });
        }

        return res.json({
            message: 'Order status updated',
            data: toOrderDTO(order),
            order
        });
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
