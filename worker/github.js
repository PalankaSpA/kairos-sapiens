// Lanza las tareas de GitHub a su hora. Los horarios propios de GitHub se atrasan: el 27-12-2026
// una tarea partió cinco horas tarde y el short de la noche nunca partió solo.
// Necesita el secreto GITHUB_LANZADOR (un permiso que solo puede correr las tareas de este
// repositorio). Sin él no hace nada y quedan los horarios de GitHub. Datos personales: ninguno.

const REPO = "PalankaSpA/kairos-sapiens";

export async function lanzarTarea(env, archivo, inputs = {}) {
  if (!env.GITHUB_LANZADOR) return false;
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${archivo}/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.GITHUB_LANZADOR}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "User-Agent": "kairos-proxy" },
    body: JSON.stringify({ ref: "main", inputs }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return Boolean(r?.ok);
}

/** El video de una edición, o el especial ("domingo"): se arma, se sube y sale a su hora. */
export const lanzarVideo = (env, cual) => lanzarTarea(env, "noticiero.yml", { cual, voz: "automatica", subir: "true", publicar: "true" });
