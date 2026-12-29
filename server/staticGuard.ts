import type { NextFunction, Request, Response } from 'express';

const SERVER_FILE = /server\.mjs/i;

/** The build puts the server's own code beside the public files, so this stops it from being downloaded. */
export function hideServerFiles(req: Request, res: Response, next: NextFunction): void {
  let path: string;
  try {
    path = decodeURIComponent(req.path);
  } catch {
    res.status(400).end();
    return;
  }
  if (SERVER_FILE.test(path)) {
    res.status(404).end();
    return;
  }
  next();
}
