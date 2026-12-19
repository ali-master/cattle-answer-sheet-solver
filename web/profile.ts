import type { Profile } from "../src/profile";

export function profileEditor(id: string, label: string) {
  const box = document.createElement("fieldset");
  box.className = "report-person";
  box.innerHTML = `
    <legend>مشخصات ${label}</legend>
    <div class="profile-fields">
      <label>عنوان<select name="title"><option value="">بدون عنوان</option><option>خانم</option><option>آقای</option></select></label>
      <label>نام<input id="${id}-name" name="name" maxlength="40"></label>
      <label>نام خانوادگی<input name="family" maxlength="60"></label>
      <label>سن<input name="age" inputmode="numeric" maxlength="3"></label>
      <label>تحصیلات<input name="education" maxlength="60"></label>
      <label>شغل<input name="occupation" maxlength="60"></label>
    </div>
    <label class="profile-extra"><input type="checkbox"> درج سن، تحصیلات و شغل در گزارش</label>`;
  const fields = box.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]");
  const extra = box.querySelector<HTMLInputElement>("[type=checkbox]")!;
  const name = box.querySelector<HTMLInputElement>('[name="name"]')!;
  const family = box.querySelector<HTMLInputElement>('[name="family"]')!;
  for (const field of fields) field.autocomplete = "off";
  function fill(profile?: Profile, includeDetails = false) {
    for (const field of fields) field.value = profile?.[field.name as keyof Profile] ?? "";
    extra.checked = includeDetails;
  }
  function snapshot() {
    // All fields belong to the draft, even if the PDF excludes optional details.
    const profile = Object.fromEntries(Array.from(fields, field => [field.name, field.value])) as Profile;
    return { profile, includeDetails: extra.checked };
  }
  function read() {
    const { profile: values } = snapshot();
    return {
      name: name.value.trim() || undefined,
      family: family.value.trim(),
      title: values.title,
      ...(extra.checked ? { age: values.age, education: values.education, occupation: values.occupation } : {}),
    };
  }
  return { box, name, family, fill, read, snapshot };
}
