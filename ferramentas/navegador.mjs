// Acha o Playwright instalado no projeto ou globalmente (usado só em testes e na geração de ícones).
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export function playwright() {
  const req = createRequire(import.meta.url);
  try { return req('playwright'); } catch { /* tenta o global */ }
  try { return req(join(execSync('npm root -g').toString().trim(), 'playwright')); } catch {
    console.error('Este comando precisa do Playwright com o Chromium: npm install --no-save playwright && npx playwright install chromium');
    return process.exit(1);
  }
}
