import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

import { PublicShell } from "@/components/public/PublicShell";
import { ParallaxHero } from "@/components/public/ParallaxHero";
import {
  AnnouncementsSection,
  BenefitGrid,
  FaqPreview,
  FinalCta,
  HiringProcess,
  LifeAtOxford,
} from "@/components/public/landing-sections";
import { Button } from "@/components/ui/button";
import { peso, useAnnouncements, useCompany, useLandingJobs } from "@/lib/landing";
import { useLightOnly } from "@/lib/theme";
import heroImage from "@/assets/hero-oxford-suites.jpg";

export const Route = createFileRoute("/_landing/")({
  head: () => ({
    meta: [
      { title: "Oxford Suites Makati — Hotel, Dining & Careers" },
      {
        name: "description",
        content:
          "Discover Oxford Suites Makati: elegant suites, distinctive dining, event venues, and hospitality careers with our HRMS recruitment portal.",
      },
      { property: "og:title", content: "Oxford Suites Makati — Hotel, Dining & Careers" },
      {
        property: "og:description",
        content:
          "Discover Oxford Suites Makati: elegant suites, distinctive dining, event venues, and hospitality careers with our HRMS recruitment portal.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/oxford-mark-maroon.png" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "/" }],
  }),
  component: Landing,
});

function Landing() {
  const { company } = useCompany();
  const { jobs, loading: jobsLoading } = useLandingJobs();
  const { announcements, loading: announcementsLoading } = useAnnouncements(3);

  const openJobs = jobs.filter((j) => (j.vacancies ?? 0) - (j.filled ?? 0) > 0);

  // Build at least 5 items per track half so the 5-column row is always full
  const marqueeTrack =
    openJobs.length === 0
      ? []
      : Array.from(
          { length: Math.max(1, Math.ceil(5 / openJobs.length)) },
          () => openJobs,
        ).flat();

  useLightOnly();

  return (
    <PublicShell>
      {/* 1-row 5-column marquee + overall job info card on hover */}
      <style>{`
        .oxford-five-marquee {
          container-type: inline-size;
          --row-cols: 2;
          --row-gap: 12px;
        }
        @media (min-width: 480px) {
          .oxford-five-marquee {
            --row-cols: 3;
          }
        }
        @media (min-width: 768px) {
          .oxford-five-marquee {
            --row-cols: 5;
            --row-gap: 14px;
          }
        }
        @media (hover: none) {
          .oxford-five-marquee .oxford-marquee-overlay {
            opacity: 1;
            justify-content: flex-end;
            backdrop-filter: none;
            background: linear-gradient(to top, rgb(0 0 0 / 0.85), rgb(0 0 0 / 0.45) 45%, transparent 75%);
          }
          .oxford-five-marquee .oxford-marquee-overlay .mq-detail {
            display: none;
          }
          .oxford-five-marquee .oxford-marquee-overlay h3 {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
          }
          .oxford-five-marquee .oxford-marquee-overlay * {
            color: #fff !important;
            border-color: rgb(255 255 255 / 0.35) !important;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .oxford-marquee-track-left {
            animation: none;
          }
        }
        .oxford-marquee-card {
          width: calc((100cqw - (var(--row-cols) - 1) * var(--row-gap)) / var(--row-cols));
          transition:
            transform 280ms cubic-bezier(0.22, 1, 0.36, 1),
            box-shadow 280ms ease,
            border-color 280ms ease;
          will-change: transform;
        }
        .oxford-five-marquee .oxford-marquee-card:hover {
          z-index: 20;
          transform: translateY(-4px) scale(1.04);
          border-color: color-mix(in oklch, var(--primary) 55%, transparent);
          box-shadow: 0 18px 34px -12px rgba(24, 16, 18, 0.22);
        }
        @keyframes oxford-marquee-left {
          0% {
            transform: translate3d(0, 0, 0);
          }
          100% {
            transform: translate3d(-50%, 0, 0);
          }
        }
        .oxford-marquee-track-left {
          display: flex;
          width: max-content;
          animation: oxford-marquee-left 28s linear infinite;
          will-change: transform;
        }
        .oxford-five-marquee:hover .oxford-marquee-track-left {
          animation-play-state: paused;
        }
      `}</style>

      <ParallaxHero
        image={heroImage}
        imageAlt="Oxford Suites Makati lobby with warm lighting and marble finishes"
        title="A career worth checking into."
        body={
          <div className="mt-5 max-w-xl">
            <p className="text-base leading-relaxed text-primary-foreground/85">
              {company.overview}
            </p>
          </div>
        }
        actions={
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link to="/jobs">
                Browse open roles <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="w-full border-primary-foreground/35 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground sm:w-auto"
            >
              <Link to="/about">Why Oxford Suites</Link>
            </Button>
          </div>
        }
      />

      <BenefitGrid />
      <LifeAtOxford />
      <HiringProcess />

      {/* Featured Job Openings — 1 Larger Row, 5 Posters Per Row, Overall Info on Hover */}
      <section className="py-16 md:py-24">
        <div className="mx-auto max-w-7xl px-4 text-center md:px-8">
          <div className="inline-flex items-center text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            <span>Recruitment</span>
          </div>

          <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-foreground md:text-5xl">
            Featured job openings
          </h2>

          <div className="mt-3">
            <Link
              to="/jobs"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
            >
              View all vacancies <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-12 px-4 md:px-6">
          {jobsLoading ? (
            <div className="oxford-five-marquee mx-auto max-w-7xl">
              <div className="flex gap-3.5 overflow-hidden py-2.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="oxford-marquee-card aspect-square shrink-0 animate-pulse rounded-2xl border border-border/70 bg-white p-2 shadow-2xs"
                  >
                    <div className="h-full w-full rounded-xl bg-muted" />
                  </div>
                ))}
              </div>
            </div>
          ) : openJobs.length === 0 ? (
            <div className="mx-auto max-w-3xl">
              <div className="rounded-2xl border border-border/80 bg-white p-12 text-center shadow-xs">
                <p className="text-sm text-muted-foreground">
                  No featured openings right now. Check back soon or view all vacancies.
                </p>
                <Button asChild className="mt-4" variant="outline">
                  <Link to="/jobs">View all vacancies</Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="oxford-five-marquee mx-auto max-w-7xl">
              <div className="w-full overflow-hidden py-2.5">
                <div className="oxford-marquee-track-left">
                  {[0, 1].map((copyIdx) => (
                    <div
                      key={copyIdx}
                      aria-hidden={copyIdx === 1}
                      className="flex shrink-0"
                      style={{
                        gap: "var(--row-gap)",
                        paddingRight: "var(--row-gap)",
                      }}
                    >
                      {marqueeTrack.map((job, idx) => {
                        const slotsLeft = Math.max(0, job.vacancies - job.filled);

                        return (
                          <Link
                            key={`${copyIdx}-${job.id}-${idx}`}
                            to="/jobs/$jobId"
                            params={{ jobId: job.id }}
                            tabIndex={copyIdx === 1 ? -1 : 0}
                            aria-label={`Apply for ${job.title}`}
                            className="oxford-marquee-card group relative aspect-square shrink-0 overflow-hidden rounded-2xl border border-border/75 bg-white p-2 shadow-2xs"
                          >
                            {/* Base Hiring Poster */}
                            {job.picture ? (
                              <img
                                src={job.picture}
                                alt={`${job.title} hiring poster`}
                                className="h-full w-full rounded-xl object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                                loading="lazy"
                                decoding="async"
                              />
                            ) : (
                              <div className="flex h-full w-full flex-col items-center justify-center rounded-xl bg-[#faf8f5] p-3 text-center">
                                <span className="line-clamp-1 text-[10px] font-semibold uppercase tracking-widest text-gold">
                                  {job.department || "Oxford Suites"}
                                </span>
                                <span className="mt-1.5 line-clamp-2 font-display text-sm font-semibold leading-tight text-foreground">
                                  {job.title}
                                </span>
                                <span className="mt-2.5 inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-medium text-primary-foreground">
                                  Apply Now
                                </span>
                              </div>
                            )}

                            {/* Overall Job Info Overlay on Hover */}
                            <div className="oxford-marquee-overlay absolute inset-0 flex flex-col justify-between rounded-2xl bg-white/95 p-4 opacity-0 backdrop-blur-[2px] transition-opacity duration-250 group-hover:opacity-100 group-focus-visible:opacity-100">
                              <div>
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-gold">
                                    {job.department || "Hospitality"}
                                  </span>
                                  <span className="shrink-0 rounded-full bg-success/12 px-2 py-0.5 text-[10px] font-semibold text-success">
                                    {slotsLeft} {slotsLeft === 1 ? "slot" : "slots"}
                                  </span>
                                </div>

                                <h3 className="mt-1.5 line-clamp-1 font-display text-base font-semibold leading-snug text-foreground">
                                  {job.title}
                                </h3>

                                <div className="mq-detail mt-1.5 space-y-0.5 text-[11px] leading-tight text-muted-foreground">
                                  <p className="truncate">
                                    <span className="font-medium text-foreground">
                                      {job.employmentType}
                                    </span>
                                    {job.schedule ? ` · ${job.schedule}` : ""}
                                  </p>
                                  {job.salaryMax > 0 && (
                                    <p className="truncate font-medium text-foreground">
                                      {peso(job.salaryMin)} – {peso(job.salaryMax)}/mo
                                    </p>
                                  )}
                                </div>

                                <p className="mq-detail mt-2 line-clamp-3 border-t border-dashed border-border/80 pt-2 text-[11px] leading-snug text-muted-foreground">
                                  {job.description || job.summary}
                                </p>
                              </div>

                              <div className="flex items-center justify-between pt-1.5 text-[11px] font-semibold text-primary">
                                <span>Apply Now</span>
                                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      <AnnouncementsSection announcements={announcements} loading={announcementsLoading} />

      <FaqPreview faqs={company.faqs} contactEmail={company.email} />

      <FinalCta />
    </PublicShell>
  );
}