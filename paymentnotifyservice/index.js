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

const ORDER_SERVICE_URL = process.env.ORDER_SERVICE_URL || 'http://localhost:8083';

app.use(cors());
app.use(express.json());

const paymentSchema = new mongoose.Schema(
    {
        orderId: { type: String, required: true },
        paymentMethod: { type: String, enum: ['COD', 'BANKING', 'Banking'], required: true },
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

function normalizePaymentMethod(method) {
    if (!method) {
        return 'COD';
    }
    const normalized = String(method).toUpperCase();
    return normalized === 'BANKING' ? 'BANKING' : 'COD';
}

function unwrapServicePayload(payload) {
    if (payload && typeof payload === 'object' && payload.data) {
        return payload.data;
    }
    return payload;
}

app.get('/health', (_req, res) => {
    res.json({ service: 'paymentnotifyservice', status: 'ok' });
});

app.get('/notifications', async (_req, res) => {
    try {
        const notifications = await Notification.find().sort({ createdAt: -1 }).limit(30);
        return res.json({
            data: notifications.map((item) => ({
                id: item._id.toString(),
                orderId: item.orderId,
                message: item.message,
                createdAt: item.createdAt
            })),
            notifications
        });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
});

app.post('/payments', async (req, res) => {
    try {
        const { orderId, paymentMethod, method } = req.body;
        const selectedMethod = normalizePaymentMethod(paymentMethod || method);

        if (!orderId || !(paymentMethod || method)) {
            return res.status(400).json({ message: 'orderId and method are required' });
        }

        const orderResponse = await fetch(`${ORDER_SERVICE_URL}/orders/${orderId}`);
        if (!orderResponse.ok) {
            return res.status(404).json({ message: 'Order not found' });
        }

        const orderRaw = await orderResponse.json();
        const order = unwrapServicePayload(orderRaw);
        const nextStatus = 'PAID';

        const updateResponse = await fetch(`${ORDER_SERVICE_URL}/orders/${orderId}/status`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: nextStatus, paymentMethod: selectedMethod })
        });

        if (!updateResponse.ok) {
            return res.status(500).json({ message: 'Could not update order status' });
        }

        const updatedOrderPayloadRaw = await updateResponse.json();
        const updatedOrderPayload = unwrapServicePayload(updatedOrderPayloadRaw);

        const payment = await Payment.create({
            orderId,
            paymentMethod: selectedMethod,
            amount: Number(order.totalAmount),
            status: 'SUCCESS'
        });

        const notifyMessage = `Order ${orderId} payment successful with ${selectedMethod}`;
        console.log(`[NOTIFICATION] ${notifyMessage}`);

        const notification = await Notification.create({
            orderId,
            message: notifyMessage
        });

        return res.status(201).json({
            message: 'Payment successful',
            data: {
                payment: {
                    id: payment._id.toString(),
                    orderId: payment.orderId,
                    paymentMethod: payment.paymentMethod,
                    amount: payment.amount,
                    status: payment.status,
                    createdAt: payment.createdAt
                },
                order: updatedOrderPayload,
                notification: {
                    id: notification._id.toString(),
                    orderId: notification.orderId,
                    message: notification.message,
                    createdAt: notification.createdAt
                }
            },
            payment,
            order: updatedOrderPayload,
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
