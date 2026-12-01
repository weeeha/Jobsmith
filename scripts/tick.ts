// Runs the maintenance tick of a deployed copy: pnpm jobs:tick
// Reads APP_URL and CRON_SECRET from the environment, posts with the bearer and
// prints the step counts. The tick itself runs on the server.
async function main(): Promise<void> {
  const base = process.env.APP_URL;
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("Set APP_URL and CRON_SECRET.");
    process.exitCode = 1;
    return;
  }
  const response = await fetch(new URL("/api/jobs/tick", base), {
    method: "POST",
    headers: { authorization: `Bearer ${secret}` },
  });
  console.info(response.status, await response.text());
  if (!response.ok) process.exitCode = 1;
}

void main();
