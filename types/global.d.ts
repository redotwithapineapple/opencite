export {};

declare global {
  interface Window {
    Publik?: {
      signIn: (options: { embedUrl: string }) => Promise<{ signedIn: boolean }>;
    };
  }
}
