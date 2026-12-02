// Kartu properti admin (dipakai halaman Properti dan bagian Properti di Detail Studio, decision 21 rencana studio-properti)
import { test } from "node:test";
import assert from "node:assert/strict";
import { propertyCard } from "../../js/components/propertyCard.js";
import { flat } from "../helpers/markup.js";

const property = (overrides = {}) => ({ id: 4, name: "Topi <b>", category: "Kacamata", qty: 2, img: "/media/t.jpg", studio_id: 1, studio_name: "Mawar <i>", ...overrides });

test("propertyCard: tombol admin:openProperty (foto, nama di-escape, Qty., catatan kecil), aria-pressed mengikuti open", () => {
  assert.equal(
    flat(propertyCard(property(), { open: true, note: "Mawar <i>" })),
    `<button class="pcard on" type="button" data-action="admin:openProperty" data-id="4" aria-pressed="true"><span class="pcimg" style="background-image:url('/media/t.jpg')" aria-hidden="true"></span><b>Topi &lt;b&gt;</b><span class="sm">Qty. 2</span><small class="m">Mawar &lt;i&gt;</small></button>`,
  );
  const closed = flat(propertyCard(property({ img: "", qty: 0 }), { open: false, note: "Kacamata" }));
  assert.match(closed, /^<button class="pcard" type="button" data-action="admin:openProperty" data-id="4" aria-pressed="false"><span class="pcimg" style="" aria-hidden="true"><svg/);
  assert.match(closed, /<span class="sm">Qty\. 0 <span class="tag no">Habis<\/span><\/span><small class="m">Kacamata<\/small><\/button>$/);
});

test("propertyCard: tanpa catatan → tanpa <small>", () => {
  assert.doesNotMatch(flat(propertyCard(property(), { open: false })), /<small/);
});
