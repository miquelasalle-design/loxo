"use client";
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="wrap page"><div className="empty" role="alert"><h1 style={{ fontSize: "clamp(1.8rem,4vw,2.8rem)" }}>Esta pantalla ha fallado</h1>
      <p>Tus viajes siguen guardados en este dispositivo.</p>
      <div className="row wrap-x"><button className="btn primary" onClick={() => retry()}>Volver a intentarlo</button><Link className="btn" href="/viajes">Ir a mis viajes</Link></div></div></div>
  );
}
