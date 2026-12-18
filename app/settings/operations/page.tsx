import { PageHeading } from "@/components/common/page-heading";
import { pageContainer } from "@/components/common/production-ui";
import { PublicShell } from "@/components/layout/public-shell";
import { JobOperationsCenter } from "@/components/jobs/job-operations-center";
import { getMockJobOperations } from "@/lib/api/job-operations";

export const metadata = {
  title: "Job operations | EarnProof",
  description:
    "Review export and maintenance job status, progress, ownership, retry eligibility, and cancellation.",
};

export default function JobOperationsPage() {
  return (
    <PublicShell>
      <section className={`${pageContainer} gap-8 sm:gap-10`}>
        <PageHeading
          description="Bounded status, phase, progress, ownership, retry eligibility, cancellation, and failure classification across exports and maintenance work. Job inputs and secrets are never shown."
          eyebrow="Administration"
          title="Job operations"
        />
        <JobOperationsCenter
          actor={{ id: "user-1", role: "operator" }}
          jobs={getMockJobOperations()}
        />
      </section>
    </PublicShell>
  );
}
