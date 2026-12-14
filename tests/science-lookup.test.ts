import { expect, it, vi } from "vitest";
import { lookupScience, type ScienceWeb } from "../src/science-lookup";

function setup(body: unknown, returnedUrl?: string, statusCode = 200) {
  const fetch = vi.fn<ScienceWeb["fetch"]>(async ({url}) => ({
    url: returnedUrl ?? url, statusCode, truncated: false,
    body:{kind:"text",content:JSON.stringify(body)},
  }));
  return { fetch };
}

it("checks DOI identity and compares the expected title locally", async () => {
  const web = setup({message:{DOI:"10.1109/MCSE.2007.55",title:["Matplotlib: A 2D Graphics Environment"]}});
  const result=await lookupScience(web,{database:"crossref",identifier:"https://doi.org/10.1109/MCSE.2007.55",expected_title:"Different title"});
  expect(result).toMatchObject({doi:"10.1109/mcse.2007.55",titleMatch:false,responseTextSha256:expect.stringMatching(/^[0-9a-f]{64}$/u)});
  expect(web.fetch.mock.calls[0][0].url).toBe("https://api.crossref.org/works/10.1109/mcse.2007.55");
  await expect(lookupScience(web,{database:"crossref",identifier:"https://example.org/10.1109/MCSE.2007.55"})).rejects.toThrow("Crossref DOI");
  await expect(lookupScience(web,{database:"crossref",identifier:"10.1109/different"})).rejects.toThrow("different DOI");
});

it("normalizes public PMID and CID records and rejects another origin", async () => {
  const med=setup({result:{"123":{uid:"123",title:"Public fixture",articleids:[{idtype:"doi",value:"10.0000/example"}]}}});
  expect(await lookupScience(med,{database:"pubmed",identifier:"123"})).toMatchObject({pmid:"123",doi:"10.0000/example"});
  const data={PropertyTable:{Properties:[{CID:2244,Title:"Aspirin",MolecularFormula:"C9H8O4"}]}};
  expect(await lookupScience(setup(data),{database:"pubchem",identifier:"2244"})).toMatchObject({title:"Aspirin",molecularFormula:"C9H8O4"});
  await expect(lookupScience(setup(data,"https://example.org/"),{database:"pubchem",identifier:"2244"})).rejects.toThrow("complete public metadata");
});
