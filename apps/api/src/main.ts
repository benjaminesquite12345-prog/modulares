import { loadConfig } from './config/config';
import { createApp } from './bootstrap';

async function main() {
  const cfg = loadConfig();
  const app = await createApp(cfg);
  await app.listen(cfg.API_PORT);
  console.log(`API de MODULARES escuchando en el puerto ${cfg.API_PORT}`);
}

void main();
