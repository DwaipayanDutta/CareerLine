export const STATUSES = ['Discovered','Shortlisted','Preparing','Ready to Apply','Submitted','Responded','Assessment','Interview','Offer','Hired','Rejected','Withdrawn','Closed'];
export type NewJob = { title: string; company: string; url: string; description: string; location?: string; posted?: string };
export type Job = Required<NewJob> & { id: number; status: string; notes: string; added: string };
export type Board = { id: number; type: string; slug: string; keyword: string; exclude: string; location: string };
