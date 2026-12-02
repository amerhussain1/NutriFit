declare namespace Deno {
  export type ServeHandler = (req: Request) => Response | Promise<Response>;
  export function serve(handler: ServeHandler): void;
}