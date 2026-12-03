/* Split It Pal settings.
   googleClientId: your Google OAuth "Web application" Client ID (ends in .apps.googleusercontent.com).
     It is public, not a secret. Never put the client secret in this repo.
     While it is empty, the app runs without sign-in. Once it is set, Google sign-in is required.
   adminEmails: Google accounts that are admins of every trip. Admins can make other people admins per trip. */
window.SPLIT_IT_PAL_CONFIG = {
  googleClientId: '954999231670-jkjrflkn6s3f6hqqe33mikgf1oghg0rn.apps.googleusercontent.com',
  adminEmails: ['omkardbz123@gmail.com'],
  // Set after the Cloudflare API is deployed: 'https://splititpal-api.omkardbz123.workers.dev'
  apiUrl: '',
};
