// Resumo somente leitura para o widget do iPhone.
//
// A rota é pública (o widget não faz login), então devolve só o mínimo:
// nomes dos treinos do plano ativo, dias/contagens e sequência. Nunca inclua
// aqui nome, e-mail, uid, cargas ou exercícios.
//
// Variáveis de ambiente (Vercel, sem VITE_ na frente):
//   FIREBASE_SERVICE_ACCOUNT  JSON inteiro da conta de serviço do Firebase
//   WIDGET_USER_EMAIL         e-mail da conta cujo resumo será mostrado
//   WIDGET_TIME_ZONE          opcional, padrão Europe/Dublin
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { initializeFirestore } from "firebase-admin/firestore";
import { buildSummary } from "./_widgetSummary.js";

const MAX_SESSIONS = 400;

let services = null;
let cachedUid = null;

const getServices = () => {
  if (services) return services;
  const app =
    getApps()[0] ||
    initializeApp({
      credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    });
  services = {
    auth: getAuth(app),
    // REST em vez de gRPC: cold start bem menor em serverless.
    db: initializeFirestore(app, { preferRest: true }),
  };
  return services;
};

export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // 200 de propósito: o iPhone recusa instalar o widget se a rota responder 4xx.
  if (!process.env.FIREBASE_SERVICE_ACCOUNT || !process.env.WIDGET_USER_EMAIL) {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ ready: false });
    return;
  }

  try {
    const { auth, db } = getServices();
    cachedUid ??= (await auth.getUserByEmail(process.env.WIDGET_USER_EMAIL)).uid;

    const owned = (name) => db.collection(name).where("userId", "==", cachedUid);
    const [workouts, programs, sessions] = await Promise.all([
      owned("workouts").orderBy("order").get(),
      owned("programs").get(),
      owned("sessions").orderBy("date", "desc").limit(MAX_SESSIONS).get(),
    ]);

    const rows = (snapshot) =>
      snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    const summary = buildSummary({
      workouts: rows(workouts),
      programs: rows(programs),
      sessions: rows(sessions).map((s) => ({
        workoutId: s.workoutId,
        date: s.date.toDate(),
      })),
      now: new Date(),
      timeZone: process.env.WIDGET_TIME_ZONE || "Europe/Dublin",
    });

    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=60");
    res.status(200).json({ ready: true, ...summary });
  } catch (error) {
    // Só o código/mensagem: o erro inteiro pode carregar dados da credencial.
    console.error("[widget] Falha ao montar resumo:", error?.code || error?.name);
    res.status(500).json({ error: "Erro ao montar resumo" });
  }
}
