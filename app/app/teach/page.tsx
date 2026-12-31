import type { Metadata } from "next";
import { Kalam } from "next/font/google";
import { Teach } from "@/components/teach";

const chalk = Kalam({ weight: "400", subsets: ["latin"], variable: "--font-chalk" });

export const metadata: Metadata = { title: "Teach mode · Pulsar" };

/**
 * Home sends you here with ?ask= what you want explained, and &voice=1 when you
 * said it aloud. ?lesson= opens one from the history.
 */
export default async function TeachTab({ searchParams }: PageProps<"/app/teach">) {
  const { ask, voice, lesson } = await searchParams;
  const topic = typeof ask === "string" ? ask.slice(0, 1000) : "";
  const past = typeof lesson === "string" ? lesson : "";
  return <Teach key={past || topic} past={past} ask={topic} spoken={voice === "1"} font={chalk.variable} />;
}
