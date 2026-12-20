export type DonationNotification = {
  kind: "reservation" | "delivered" | "cancelled";
  pickupId: string;
  volunteerEmail?: string;
  shelterName?: string;
};

/** Development-only stand-in; replace with SNS/Step Functions clients when AWS is configured. */
export async function notifyDonationEvent(event: DonationNotification): Promise<void> {
  if (process.env.APP_DEMO_MODE === "true") {
    console.info(`[mock-aws] ${event.kind} event queued for pickup ${event.pickupId}`);
  }
}
