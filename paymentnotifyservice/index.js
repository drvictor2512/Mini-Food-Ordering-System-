require('dotenv').config();

const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();

const PORT = process.env.PORT || 8084;
const MONGO_URL =
    process.env.MONGO_URL ||
    'mongodb+srv://trvictor2512:JMFFqg5yquRuw4GE@cluster0.5ax6vp8.mongodb.net/';
const DB_NAME = process.env.DB_NAME || 'dbfood';

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://192.168.1.103:8083';

app.use(cors());
app.use(express.json());

const paymentSchema = new mongoose.Schema(
    {
        orderId: { type: String, required: true },
        paymentMethod: { type: String, enum: ['COD', 'Banking'], required: true },
        amount: { type: Number, required: true },
        status: { type: String, enum: ['SUCCESS', 'FAILED'], default: 'SUCCESS' }
    },
    { timestamps: true }
);

const notificationSchema = new mongoose.Schema(
    {
        orderId: { type: String, required: true },
        message: { type: String, required: true }
    },
    { timestamps: true }
);

const Payment = mongoose.model('Payment', paymentSchema);
const Notification = mongoose.model('Notification', notificationSchema);

app.get('/health', (_req, res) => {
    res.json({ service: 'paymentnotifyservice', status: 'ok' });
});

app.get('/notifications', async (_req, res) => {
    try {
        const notifications = await Notification.find().sort({ createdAt: -1 }).limit(30);
        return res.json(notifications);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/payments', async (req, res) => {
    try {
        const { orderId, paymentMethod } = req.body;

        if (!orderId || !paymentMethod) {
            return res.status(400).json({ message: 'orderId and paymentMethod are required' });
        }

        if (!['COD', 'Banking'].includes(paymentMethod)) {
            return res.status(400).json({ message: 'paymentMethod must be COD or Banking' });
        }

        const orderResponse = await fetch(`${ORDER_SERVICE_URL}/orders/${orderId}`);
        if (!orderResponse.ok) {
            return res.status(404).json({ message: 'Order not found' });
        }

        const order = await orderResponse.json();
        const nextStatus = paymentMethod === 'COD' ? 'COD_PENDING' : 'PAID';

        const updateResponse = await fetch(`${ORDER_SERVICE_URL}/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: nextStatus, paymentMethod })
        });

        if (!updateResponse.ok) {
            return res.status(500).json({ message: 'Could not update order status' });
        }

        const updatedOrderPayload = await updateResponse.json();

        const payment = await Payment.create({
            orderId,
            paymentMethod,
            amount: Number(order.totalAmount),
            status: 'SUCCESS'
        });

        const notifyMessage = `Order ${orderId} payment successful with ${paymentMethod}`;
        console.log(`[NOTIFICATION] ${notifyMessage}`);

        const notification = await Notification.create({
            orderId,
            message: notifyMessage
        });

        return res.status(201).json({
            message: 'Payment successful',
            payment,
            order: updatedOrderPayload.order,
            notification
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

mongoose
    .connect(MONGO_URL, { dbName: DB_NAME })
    .then(() => {
        app.listen(PORT, () => {
            console.log(`Payment/Notification Service running on port ${PORT}`);
        });
    })
    .catch((error) => {
        console.error('Payment/Notification Service start failed:', error.message);
        process.exit(1);
    });
