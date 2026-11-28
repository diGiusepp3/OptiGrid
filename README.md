<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/c33062fb-2b0e-45da-83b2-c89da5172bc2

## Run Locally

**Prerequisites:** Node.js 20+ and MySQL 8.0.13+


1. Install dependencies:
   `npm install`
2. Create an empty MySQL database and an application user with permission to create/alter tables and read/write data in that database.
3. Copy `.env.example` to `.env`. Use `MYSQL_HOST=127.0.0.1`, `MYSQL_PORT=3306`, `MYSQL_USER=optigrid_app`, and `MYSQL_DATABASE=optigrid`; provide the database password through the protected environment file.
4. Set unique values of at least 14 characters for `FOURTHGRID_BOOTSTRAP_PASSWORD` and `FAVORCOOL_BOOTSTRAP_PASSWORD` before the first start. They are only used to create the initial `fourthgrid` and `favorcool` users; each user must change the password at first login. Do not commit real values.
5. Run the app:
   `npm run dev`

At first startup the app creates its MySQL schema and seeds only the FavorCool company profile and default rules/integration settings. It does not seed warehouses, technicians, jobs or other operational data. No SQLite file is imported. Keep an export/backup of any source database before separately planning a data migration.

The Fourth Grid account has platform administration access. A FavorCool account is scoped to the FavorCool tenant. New tenants receive a generated username and one-time password in the admin screen; the tenant must change it at first sign-in. The application stores password hashes and hashed session tokens. Sessions use an HttpOnly, SameSite=Strict cookie and require HTTPS in production.
