import express from 'express';
import cors from 'cors';
import process from 'process';
import dotenv from 'dotenv';
import { sourcesRouter } from './routes/sources.js';
import { tasksRouter } from './routes/tasks.js';

dotenv.config();

const app = express();
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:8080')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
app.use(cors({ origin: allowedOrigins }));
app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ extended: true, limit: '200mb' }));

// Liveness probe: no Triply, no I/O.
app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
});

app.get('/', (req, res) => {
    res.json({ message: 'Welcome to the Interpretation Editor API!' });
});

app.use(tasksRouter);
app.use(sourcesRouter);

// Any error forwarded by asyncHandler ends up here as a JSON response.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    const status = err.status ?? err.statusCode ?? 502;
    // Never log the error object: the Triply SDK attaches the API token to some
    // errors (err.context.token), and inspect would print it.
    console.error(err.message, `(status ${status})`, err.stack);
    res.status(status).json({ message: err.message });
});

export { app };
