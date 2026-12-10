
import { GridFSBucket } from "mongodb";
import { getMongoClient } from "./mongodb.js";

export async function getImageBucket() {
  const client = await getMongoClient();

  const db = client.db("ganga_bakery");

  return new GridFSBucket(db, {
    bucketName: "images",
  });
}
