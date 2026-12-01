import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import indexRouter from "./routes/index.router.ts";
import rateLimit from "express-rate-limit";
import morgan from "morgan";

dotenv.config();

const app = express();
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
});

app.use(cors({
  origin: '*',
}));
app.use(express.json());
app.use(limiter);
app.use(morgan("dev"));

app.listen(process.env.PORT || 5000, () =>
    console.log(`Server is running on port ${process.env.PORT || 5000}`),
);

app.use("/api", indexRouter);
