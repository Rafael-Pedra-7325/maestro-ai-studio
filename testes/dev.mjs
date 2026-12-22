// Sobe a API e o site juntos. Ctrl+C encerra os dois.
import { spawn } from "node:child_process";

// Só o site lê o teclado (atalhos do Vite). Com os dois lendo a mesma entrada, o site pode travar no Windows.
const subir = (pasta, teclado) => spawn(`npm run dev -w ${pasta}`, { stdio: [teclado, "inherit", "inherit"], shell: true });
const filhos = [subir("api", "ignore"), subir("web", "inherit")];
for (const filho of filhos) filho.on("exit", (codigo) => {
  filhos.forEach((f) => f.kill());
  process.exitCode = codigo ?? 0;
});
