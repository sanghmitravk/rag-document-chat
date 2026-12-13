import Link from "next/link";
import { ArrowRight, FileSearch, LockKeyhole, Quote, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { redirectIfSignedIn } from "@/lib/session";

const features = [
  {
    icon: FileSearch,
    title: "Grounded answers",
    body: "Questions are answered from your indexed documents. If the source does not say it, ViralLens says so.",
  },
  {
    icon: Quote,
    title: "Citations you can open",
    body: "Every factual claim points at the document, version, page, and excerpt it came from.",
  },
  {
    icon: ShieldCheck,
    title: "Private by default",
    body: "Files stay in private storage. Retrieval is filtered to your account and the active document version.",
  },
  {
    icon: LockKeyhole,
    title: "Versions that do not leak",
    body: "A replacement is searchable only after it indexes. A failed upload leaves the current version in place.",
  },
];

export default async function LandingPage() {
  await redirectIfSignedIn();
  return (
    <div className="min-h-screen bg-mist">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <div className="flex items-center gap-2">
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-white">
            Log in
          </Link>
          <Link href="/register" className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-white hover:bg-accent-hover">
            Get started
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-20">
        <section className="grid items-center gap-12 py-12 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="text-sm font-medium text-accent">Chat with your documents</p>
            <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight text-ink sm:text-5xl">
              Ask precise questions. Get answers with sources.
            </h1>
            <p className="mt-4 max-w-xl text-lg leading-relaxed text-zinc-600">
              ViralLens turns private PDFs, Word files, and notes into a citation-backed assistant. Upload a document, wait for it to index, and ask in plain language.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-hover">
                Create an account <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/login" className="rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-medium">
                I already have an account
              </Link>
            </div>
          </div>
          <div className="rounded-3xl border border-line bg-white p-5 shadow-card">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-400">Example</p>
            <p className="mt-4 text-sm leading-6 text-zinc-800">
              The agreement requires 30 days of written notice before termination.
            </p>
            <div className="mt-4 rounded-xl border border-line bg-mist p-3 text-sm">
              <p className="text-xs font-medium text-zinc-500">Sources</p>
              <p className="mt-1">Employment_Agreement.pdf — Page 8</p>
              <p className="mt-1 text-zinc-500">“Either party may terminate this agreement with 30 days written notice.”</p>
            </div>
          </div>
        </section>
        <section className="grid gap-4 md:grid-cols-3">
          {["Upload a PDF, DOCX, TXT, or Markdown file", "ViralLens extracts, chunks, and indexes the active version", "Ask a question and inspect the cited source"].map((step, index) => (
            <div key={step} className="rounded-2xl border border-line bg-white p-5">
              <p className="text-sm font-medium text-accent">0{index + 1}</p>
              <p className="mt-2 font-medium">{step}</p>
            </div>
          ))}
        </section>
        <section className="mt-12 grid gap-4 md:grid-cols-2">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className="rounded-2xl border border-line bg-white p-5">
                <Icon className="h-5 w-5 text-accent" />
                <h2 className="mt-3 font-semibold">{feature.title}</h2>
                <p className="mt-2 text-sm leading-6 text-zinc-600">{feature.body}</p>
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
