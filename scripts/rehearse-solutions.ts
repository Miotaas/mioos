import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { seedRehearsalOrganization } from "../lib/divisions/organization";
import { runSolutionsRehearsal } from "../lib/divisions/solutions-rehearsal";

async function main() {
  const temp=await mkdtemp(join(tmpdir(),"mio-solutions-rehearsal-"));
  const datasourceUrl=`file:${join(temp,"scratch.db").replace(/\\/g,"/")}`;
  let db:PrismaClient|undefined;
  try {
    execFileSync(process.execPath,[
      resolve("node_modules/prisma/build/index.js"),"db","push","--skip-generate","--schema",resolve("prisma/schema.prisma"),
    ],{env:{...process.env,DATABASE_URL:datasourceUrl,PRISMA_HIDE_UPDATE_MESSAGE:"1"},stdio:"pipe"});
    // Pass the verified scratch URL directly; ignore any real connection string.
    db=new PrismaClient({datasourceUrl});
    await seedRehearsalOrganization(db);
    const result=await runSolutionsRehearsal(db);
    console.log("MioOS · isolated Solutions rehearsal");
    console.log("Fictitious business:", result.selected);
    console.log("Head → Sales & Discovery → Engineering → Delivery → Founder");
    console.log("Prototype checks:", JSON.stringify(result.checks));
    console.log("Founder review:", result.approval);
    console.log("No messages, calls, real accounts, runtime queue or production database.");
  } finally {
    try { await db?.$disconnect(); }
    finally { await rm(temp,{recursive:true,force:true}); }
  }
}

main().catch(error=>{
  console.error(error instanceof Error ? error.message : "The Solutions rehearsal failed.");
  process.exitCode=1;
});
