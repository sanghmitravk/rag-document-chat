import { Aperture } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({ className, href = "/" }: { className?: string; href?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 font-semibold tracking-tight text-ink", className)}>
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white shadow-sm">
        <Aperture className="h-4 w-4" aria-hidden />
      </span>
      ViralLens
    </Link>
  );
}
