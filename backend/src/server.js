import { app } from './app.js';

const port = 3000;

app.listen(port, () => {
    console.log(`Backend server running at http://localhost:${port}`);
});
