import { LetterComposer } from "@/components/letter-composer";
import { config } from "@/lib/config";

export default function Home() {
  return (
    <main>
      <section className="hero shell">
        <div className="eyebrow">A note across time</div>
        <h1>Some words are meant<br />to arrive later.</h1>
        <p>Write a private letter to the person you’ll become. We’ll keep it safe, then deliver it on the day you choose.</p>
      </section>
      <LetterComposer testMode={config.testMode} />
    </main>
  );
}
