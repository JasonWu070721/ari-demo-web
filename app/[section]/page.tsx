import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/workspace-page";
import type { Section } from "@/lib/types";
import { modules } from "@/lib/replica";

const sections: string[] = [
  ...modules
    .filter((module) => module.key !== "home")
    .map((module) => module.key),
  "booking",
  "client-portal",
];

export const dynamicParams = false;

export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}

export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.includes(section as (typeof sections)[number])) notFound();
  return <WorkspacePage section={section as Section} />;
}
