import { defineConfig } from "vite";

export default defineConfig({
  build: {
    // The largest file is three.js for the Squish tab's 3D figure (~530 kB, ~133 kB
    // compressed). It only loads when that tab is opened, so it never slows the
    // first page load that this warning is meant to protect.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Keep Firebase in its own files: it rarely changes, so browsers can cache it
        // separately from the app's own code.
        codeSplitting: {
          groups: [
            { name: "firestore", test: /node_modules[\\/]@firebase[\\/](firestore|webchannel-wrapper)/ },
            { name: "firebase", test: /node_modules[\\/](@?firebase)/ },
          ],
        },
      },
    },
  },
});
