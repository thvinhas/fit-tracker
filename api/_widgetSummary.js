// Regras puras do resumo do widget (sem Firestore aqui). O prefixo "_" evita
// que a Vercel publique este arquivo como rota.
//
// Espelha Dashboard.jsx e utils/dateHelpers.js + utils/programs.js, mas com
// fuso explícito: a serverless function roda em UTC, o app roda no fuso local.

export const WEEKLY_GOAL = 5; // manter igual ao WEEKLY_GOAL do Dashboard.jsx
const HISTORY_WEEKS = 8;
const DAY_MS = 86400000;

// Dia do calendário como número inteiro (dias desde 1970), no fuso informado.
export const dayNumber = (date, timeZone) => {
  const parts = {};
  for (const { type, value } of new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date)) {
    parts[type] = Number(value);
  }
  return Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS;
};

const toKey = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
const mondayOf = (day) => day - ((new Date(day * DAY_MS).getUTCDay() + 6) % 7);

// workouts: ordenados por "order". sessions: da mais recente pra mais antiga,
// com "date" já convertido em Date.
export const buildSummary = ({ workouts, programs, sessions, now, timeZone }) => {
  const active = programs.find((p) => p.status === "active");
  const plan = workouts.filter((w) =>
    active ? w.programId === active.id : !w.programId,
  );

  const lastIndex = plan.findIndex((w) => w.id === sessions[0]?.workoutId);
  const next = plan.length > 0 ? plan[(lastIndex + 1) % plan.length] : null;

  const today = dayNumber(now, timeZone);
  const done = sessions.map((s) => ({
    workoutId: s.workoutId,
    day: dayNumber(s.date, timeZone),
  }));

  const days = new Set(done.map((s) => s.day));
  let streak = 0;
  for (let d = days.has(today) ? today : today - 1; days.has(d); d--) streak++;

  const monday = mondayOf(today);
  const weeks = Array.from({ length: HISTORY_WEEKS }, (_, i) => {
    const start = monday - (HISTORY_WEEKS - 1 - i) * 7;
    return {
      start: toKey(start),
      count: done.filter((s) => s.day >= start && s.day < start + 7).length,
    };
  });

  return {
    goal: WEEKLY_GOAL,
    streak,
    lastDay: done.length > 0 ? toKey(done[0].day) : null,
    nextId: next?.id ?? null,
    workouts: plan.map((w) => {
      const last = done.find((s) => s.workoutId === w.id);
      return { id: w.id, name: w.name, last: last ? toKey(last.day) : null };
    }),
    weeks,
  };
};
