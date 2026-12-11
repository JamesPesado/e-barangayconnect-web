# MongoDB Database Setup

This project uses MongoDB Atlas M0 and Mongoose. Database code is kept in `database/` and is separate from the React and Express application code.

## 1. Create a free Atlas cluster

1. Create an account at https://www.mongodb.com/atlas.
2. Create a new project and cluster using the free M0 tier.
3. Choose Singapore if available.
4. Wait for the cluster to finish provisioning.

## 2. Create a database user

1. Open **Database Access**.
2. Add a database user with a strong password.
3. Grant the user read/write access to the project database.

## 3. Allow development network access

1. Open **Network Access**.
2. Add `0.0.0.0/0` for local development.
3. Replace this open rule with restricted IP addresses before production deployment.

## 4. Configure the application

1. Open the cluster and choose **Connect > Drivers**.
2. Copy the connection string.
3. Replace `<username>`, `<password>`, and `<database>` as appropriate.
4. Copy `.env.example` values into `.env.local`.

Example:

```env
MONGODB_URI=mongodb+srv://YOUR_USER:YOUR_PASSWORD@YOUR_CLUSTER.mongodb.net/ebarangay?retryWrites=true&w=majority
JWT_SECRET=replace-with-a-long-random-secret
ADMIN_EMAIL=secretary@example.com
ADMIN_PASSWORD=replace-with-a-strong-password
```

Keep `.env.local` private. It is ignored by Git.

## 5. Install dependencies

```powershell
npm install mongoose bcryptjs jsonwebtoken dotenv
```

## 6. Create only the admin account

```powershell
npm run seed:admin
```

The seed creates James Eduard C. Pesado as the Barangay Secretary and no sample residents or records.
