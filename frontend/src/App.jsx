import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import './App.css';

const API = {
    user: 'http://localhost:4001',
    food: 'http://localhost:4002',
    order: 'http://localhost:4003',
    payment: 'http://localhost:4004'
};

const STORAGE_KEYS = {
    user: 'foodapp_user',
    token: 'foodapp_token'
};

const initialAuthForm = {
    name: '',
    email: '',
    password: '',
    role: 'USER'
};

const initialFoodForm = {
    name: '',
    description: '',
    price: '',
    imageUrl: ''
};

function App() {
    const [authTab, setAuthTab] = useState('login');
    const [mainTab, setMainTab] = useState('foods');
    const [authForm, setAuthForm] = useState(initialAuthForm);
    const [foodForm, setFoodForm] = useState(initialFoodForm);
    const [editingFoodId, setEditingFoodId] = useState('');
    const [selectedPaymentMethod, setSelectedPaymentMethod] = useState('COD');

    const [user, setUser] = useState(null);
    const [token, setToken] = useState('');
    const [foods, setFoods] = useState([]);
    const [cart, setCart] = useState([]);
    const [orders, setOrders] = useState([]);
    const [notifications, setNotifications] = useState([]);

    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState('');

    const pendingOrders = useMemo(
        () => orders.filter((order) => order.status === 'PENDING_PAYMENT'),
        [orders]
    );

    const cartTotal = useMemo(
        () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
        [cart]
    );

    async function fetchFoods() {
        const response = await axios.get(`${API.food}/foods`);
        setFoods(response.data);
    }

    async function fetchOrders(currentUser) {
        if (!currentUser?._id) return;
        const response = await axios.get(`${API.order}/orders`, {
            params: { userId: currentUser._id }
        });
        setOrders(response.data);
    }

    async function fetchNotifications() {
        const response = await axios.get(`${API.payment}/notifications`);
        setNotifications(response.data);
    }

    useEffect(() => {
        fetchFoods().catch(() => {
            setMessage('Khong the tai danh sach mon.');
        });

        fetchNotifications().catch(() => {
            setNotifications([]);
        });
    }, []);

    useEffect(() => {
        try {
            const savedUser = localStorage.getItem(STORAGE_KEYS.user);
            const savedToken = localStorage.getItem(STORAGE_KEYS.token);

            if (!savedUser || !savedToken) {
                return;
            }

            const parsedUser = JSON.parse(savedUser);
            setUser(parsedUser);
            setToken(savedToken);
            fetchOrders(parsedUser).catch(() => {
                setOrders([]);
            });
            setMessage(`Chao mung quay lai ${parsedUser.name}`);
        } catch (_error) {
            localStorage.removeItem(STORAGE_KEYS.user);
            localStorage.removeItem(STORAGE_KEYS.token);
        }
    }, []);

    async function handleAuth(event) {
        event.preventDefault();
        setLoading(true);
        setMessage('');

        try {
            if (authTab === 'register') {
                await axios.post(`${API.user}/register`, authForm);
                setMessage('Dang ky thanh cong. Hay dang nhap.');
                setAuthTab('login');
                return;
            }

            const response = await axios.post(`${API.user}/login`, {
                email: authForm.email,
                password: authForm.password
            });

            setUser(response.data.user);
            setToken(response.data.token);
            localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(response.data.user));
            localStorage.setItem(STORAGE_KEYS.token, response.data.token);
            setMainTab('foods');
            setMessage(`Xin chao ${response.data.user.name}`);
            await fetchFoods();
            await fetchOrders(response.data.user);
            await fetchNotifications();
        } catch (error) {
            setMessage(error.response?.data?.message || 'Xac thuc that bai.');
        } finally {
            setLoading(false);
        }
    }

    function logout() {
        setUser(null);
        setToken('');
        setCart([]);
        setOrders([]);
        localStorage.removeItem(STORAGE_KEYS.user);
        localStorage.removeItem(STORAGE_KEYS.token);
        setMessage('Da dang xuat.');
    }

    function addToCart(food) {
        setCart((current) => {
            const existing = current.find((item) => item.foodId === food._id);
            if (existing) {
                return current.map((item) =>
                    item.foodId === food._id ? { ...item, quantity: item.quantity + 1 } : item
                );
            }
            return [...current, { foodId: food._id, name: food.name, price: food.price, quantity: 1 }];
        });
    }

    function updateCartQty(foodId, qty) {
        const parsedQty = Number(qty);
        setCart((current) =>
            current
                .map((item) =>
                    item.foodId === foodId
                        ? { ...item, quantity: Number.isNaN(parsedQty) ? item.quantity : parsedQty }
                        : item
                )
                .filter((item) => item.quantity > 0)
        );
    }

    async function createOrder() {
        if (!user?._id || cart.length === 0) return;
        setLoading(true);
        setMessage('');

        try {
            await axios.post(`${API.order}/orders`, {
                userId: user._id,
                items: cart.map((item) => ({ foodId: item.foodId, quantity: item.quantity }))
            });
            setCart([]);
            await fetchOrders(user);
            setMainTab('orders');
            setMessage('Tao don thanh cong. Moi ban thanh toan.');
        } catch (error) {
            setMessage(error.response?.data?.message || 'Tao don that bai.');
        } finally {
            setLoading(false);
        }
    }

    async function payOrder(orderId) {
        setLoading(true);
        setMessage('');

        try {
            await axios.post(`${API.payment}/payments`, {
                orderId,
                paymentMethod: selectedPaymentMethod
            });
            await fetchOrders(user);
            await fetchNotifications();
            setMessage('Thanh toan thanh cong.');
        } catch (error) {
            setMessage(error.response?.data?.message || 'Thanh toan that bai.');
        } finally {
            setLoading(false);
        }
    }

    function startEditFood(food) {
        setEditingFoodId(food._id);
        setFoodForm({
            name: food.name,
            description: food.description || '',
            price: String(food.price),
            imageUrl: food.imageUrl || ''
        });
    }

    async function submitFood(event) {
        event.preventDefault();
        setLoading(true);
        setMessage('');

        try {
            const payload = {
                name: foodForm.name,
                description: foodForm.description,
                price: Number(foodForm.price),
                imageUrl: foodForm.imageUrl
            };

            if (editingFoodId) {
                await axios.put(`${API.food}/foods/${editingFoodId}`, payload);
                setMessage('Cap nhat mon an thanh cong.');
            } else {
                await axios.post(`${API.food}/foods`, payload);
                setMessage('Them mon an thanh cong.');
            }

            setEditingFoodId('');
            setFoodForm(initialFoodForm);
            await fetchFoods();
        } catch (error) {
            setMessage(error.response?.data?.message || 'Khong luu duoc mon an.');
        } finally {
            setLoading(false);
        }
    }

    async function deleteFood(foodId) {
        setLoading(true);
        setMessage('');

        try {
            await axios.delete(`${API.food}/foods/${foodId}`);
            await fetchFoods();
            setMessage('Xoa mon thanh cong.');
        } catch (error) {
            setMessage(error.response?.data?.message || 'Khong xoa duoc mon.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="app-shell">
            <header className="topbar">
                <div>
                    <p className="eyebrow">Internal Food Hub</p>
                    <h1>Dat mon noi bo cong ty</h1>
                </div>
                {user ? (
                    <div className="user-panel">
                        <div>
                            <strong>{user.name}</strong>
                            <p>{user.role}</p>
                        </div>
                        <button type="button" onClick={logout}>
                            Dang xuat
                        </button>
                    </div>
                ) : null}
            </header>

            {!user ? (
                <section className="auth-wrap">
                    <div className="tab-bar">
                        <button
                            type="button"
                            className={authTab === 'login' ? 'tab active' : 'tab'}
                            onClick={() => setAuthTab('login')}
                        >
                            Dang nhap
                        </button>
                        <button
                            type="button"
                            className={authTab === 'register' ? 'tab active' : 'tab'}
                            onClick={() => setAuthTab('register')}
                        >
                            Dang ky
                        </button>
                    </div>

                    <form className="auth-form" onSubmit={handleAuth}>
                        <h2>{authTab === 'login' ? 'Chao mung tro lai' : 'Tao tai khoan moi'}</h2>
                        {authTab === 'register' ? (
                            <input
                                placeholder="Ho ten"
                                value={authForm.name}
                                onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })}
                                required
                            />
                        ) : null}
                        <input
                            type="email"
                            placeholder="Email cong ty"
                            value={authForm.email}
                            onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })}
                            required
                        />
                        <input
                            type="password"
                            placeholder="Mat khau"
                            value={authForm.password}
                            onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })}
                            required
                        />
                        {authTab === 'register' ? (
                            <select
                                value={authForm.role}
                                onChange={(event) => setAuthForm({ ...authForm, role: event.target.value })}
                            >
                                <option value="USER">USER</option>
                                <option value="ADMIN">ADMIN</option>
                            </select>
                        ) : null}
                        <button type="submit" disabled={loading}>
                            {loading ? 'Dang xu ly...' : authTab === 'login' ? 'Vao he thong' : 'Dang ky ngay'}
                        </button>
                    </form>
                </section>
            ) : (
                <main className="dashboard">
                    <div className="tab-bar main-tabs">
                        <button
                            type="button"
                            className={mainTab === 'foods' ? 'tab active' : 'tab'}
                            onClick={() => setMainTab('foods')}
                        >
                            Danh sach food
                        </button>
                        <button
                            type="button"
                            className={mainTab === 'orders' ? 'tab active' : 'tab'}
                            onClick={() => setMainTab('orders')}
                        >
                            Order va thanh toan
                        </button>
                    </div>

                    {mainTab === 'foods' ? (
                        <section className="content-grid">
                            <article className="card food-panel">
                                <div className="card-head">
                                    <h2>Mon an hom nay</h2>
                                    <button type="button" onClick={() => fetchFoods()}>
                                        Tai lai
                                    </button>
                                </div>

                                <div className="food-list">
                                    {foods.map((food) => (
                                        <div className="food-item" key={food._id}>
                                            <div className="food-row">
                                                <h3>{food.name}</h3>
                                                <span>{food.price.toLocaleString()} VND</span>
                                            </div>
                                            <p>{food.description || 'Mon ngon trong ngay'}</p>
                                            <div className="actions">
                                                <button type="button" onClick={() => addToCart(food)}>
                                                    Them vao gio
                                                </button>
                                                {user.role === 'ADMIN' ? (
                                                    <>
                                                        <button type="button" onClick={() => startEditFood(food)}>
                                                            Sua
                                                        </button>
                                                        <button type="button" onClick={() => deleteFood(food._id)}>
                                                            Xoa
                                                        </button>
                                                    </>
                                                ) : null}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </article>

                            <article className="card cart-panel">
                                <h2>Gio hang</h2>
                                {cart.length === 0 ? (
                                    <p className="hint">Chua co mon trong gio.</p>
                                ) : (
                                    <div className="cart-list">
                                        {cart.map((item) => (
                                            <div className="cart-item" key={item.foodId}>
                                                <div>
                                                    <strong>{item.name}</strong>
                                                    <p>{item.price.toLocaleString()} VND</p>
                                                </div>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={item.quantity}
                                                    onChange={(event) => updateCartQty(item.foodId, event.target.value)}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                )}
                                <p className="total">Tong gio: {cartTotal.toLocaleString()} VND</p>
                                <button type="button" disabled={cart.length === 0 || loading} onClick={createOrder}>
                                    Tao order
                                </button>
                            </article>

                            {user.role === 'ADMIN' ? (
                                <article className="card admin-panel">
                                    <h2>{editingFoodId ? 'Cap nhat mon an' : 'Them mon an'}</h2>
                                    <form onSubmit={submitFood}>
                                        <input
                                            placeholder="Ten mon"
                                            value={foodForm.name}
                                            onChange={(event) => setFoodForm({ ...foodForm, name: event.target.value })}
                                            required
                                        />
                                        <input
                                            placeholder="Mo ta"
                                            value={foodForm.description}
                                            onChange={(event) =>
                                                setFoodForm({ ...foodForm, description: event.target.value })
                                            }
                                        />
                                        <input
                                            type="number"
                                            min="0"
                                            placeholder="Gia"
                                            value={foodForm.price}
                                            onChange={(event) => setFoodForm({ ...foodForm, price: event.target.value })}
                                            required
                                        />
                                        <input
                                            placeholder="Image URL"
                                            value={foodForm.imageUrl}
                                            onChange={(event) =>
                                                setFoodForm({ ...foodForm, imageUrl: event.target.value })
                                            }
                                        />
                                        <button type="submit">{editingFoodId ? 'Luu thay doi' : 'Them mon'}</button>
                                    </form>
                                </article>
                            ) : null}
                        </section>
                    ) : (
                        <section className="content-grid orders-grid">
                            <article className="card order-panel">
                                <h2>Order cua ban</h2>
                                <div className="order-list">
                                    {orders.map((order) => (
                                        <div className="order-item" key={order._id}>
                                            <div className="food-row">
                                                <strong>{order._id}</strong>
                                                <span className="pill">{order.status}</span>
                                            </div>
                                            <ul>
                                                {order.items.map((item) => (
                                                    <li key={`${order._id}-${item.foodId}`}>
                                                        {item.foodName} x {item.quantity} = {item.subTotal.toLocaleString()} VND
                                                    </li>
                                                ))}
                                            </ul>
                                            <p>Tong: {order.totalAmount.toLocaleString()} VND</p>

                                            {order.status === 'PENDING_PAYMENT' ? (
                                                <div className="pay-row">
                                                    <select
                                                        value={selectedPaymentMethod}
                                                        onChange={(event) => setSelectedPaymentMethod(event.target.value)}
                                                    >
                                                        <option value="COD">COD</option>
                                                        <option value="Banking">Banking</option>
                                                    </select>
                                                    <button type="button" onClick={() => payOrder(order._id)}>
                                                        Thanh toan
                                                    </button>
                                                </div>
                                            ) : null}
                                        </div>
                                    ))}
                                </div>
                                {pendingOrders.length === 0 ? (
                                    <p className="hint">Khong co don cho thanh toan.</p>
                                ) : null}
                            </article>

                            <article className="card notify-panel">
                                <h2>Thong bao moi</h2>
                                <div className="notify-list">
                                    {notifications.length === 0 ? (
                                        <p className="hint">Chua co thong bao.</p>
                                    ) : (
                                        notifications.map((item) => (
                                            <div className="notify-item" key={item._id}>
                                                <p>{item.message}</p>
                                                <small>{new Date(item.createdAt).toLocaleString()}</small>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </article>
                        </section>
                    )}
                </main>
            )}

            <footer className="footer">
                <p>JWT: {token ? `${token.slice(0, 20)}...` : 'Chua dang nhap'}</p>
                <p>{message}</p>
            </footer>
        </div>
    );
}

export default App;
