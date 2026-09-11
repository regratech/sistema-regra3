import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// Depois de um deploy, os arquivos das telas mudam de nome. Quem estava com o
// sistema aberto pedia um arquivo que não existe mais e ficava com a tela em
// branco até dar F5. Recarrega sozinho para buscar a versão nova; a trava de
// 10 segundos evita recarregar em laço se o problema for outro.
window.addEventListener("vite:preloadError", () => {
  try {
    const ultima = Number(sessionStorage.getItem("r3.recargaAposDeploy") || 0);
    if (Date.now() - ultima < 10_000) return;
    sessionStorage.setItem("r3.recargaAposDeploy", String(Date.now()));
  } catch {
    // Sem sessionStorage não há como travar o laço: melhor não recarregar.
    return;
  }
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(<App />);
