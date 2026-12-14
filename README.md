# Student Marketplace (SMp)

A student marketplace application built with React, Express, Firebase, and Cloudinary. Features include product listings, secure escrow payments, and user authentication.

## Features

- **User Authentication**: Firebase-based sign-in/sign-up
- **Product Listings**: Browse and list items for sale
- **Escrow System**: Secure 4-digit PIN verification for order delivery
- **Media Uploads**: Cloudinary integration for product images
- **Payment Integration**: Flutterwave for secure transactions
- **Real-time Database**: Firestore for data persistence

## Prerequisites

- Node.js (v22 or higher recommended)
- npm or pnpm
- Firebase project with Authentication and Firestore enabled
- Cloudinary account for media uploads

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/fisayomiadedigba-wq/LcMp.git
   cd LcMp
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create a `.env` file in the root directory and add your configuration:
   ```env
   VITE_FIREBASE_API_KEY=your_firebase_api_key
   VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your_project_id
   VITE_FIREBASE_STORAGE_BUCKET=your_bucket.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
   VITE_FIREBASE_APP_ID=your_app_id

   VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
   VITE_CLOUDINARY_UPLOAD_PRESET=your_upload_preset
   ```

   See `.env.example` for reference.

## Running the App

Development mode:
```bash
npm run dev
```

The server will start on `http://localhost:3000`

## Build for Production

```bash
npm run build
npm start
```

## Tech Stack

- **Frontend**: React 19, Vite, TailwindCSS
- **Backend**: Express.js
- **Authentication**: Firebase Auth
- **Database**: Firestore
- **Storage**: Cloudinary
- **Payments**: Flutterwave
- **Language**: TypeScript
