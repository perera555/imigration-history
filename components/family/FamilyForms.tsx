"use client";

import { useActionState, useState, useSyncExternalStore, useTransition } from "react";
import { useToastOn } from "@/components/Toaster";
import { SubmitButton } from "@/components/SubmitButton";
import { DateInput } from "@/components/DateInput";
import { NationalitySelect } from "@/components/NationalitySelect";
import {
  addExistingMember,
  addNewMember,
  createFamily,
  createFamilyShareLink,
  createInviteLink,
  joinFamily,
  renameFamily,
  stopFamilyShareLink,
  stopInviteLink,
} from "@/lib/family/actions";
import { RELATIONSHIPS } from "@/lib/family/relationships";


export function RelationshipSelect({ name = "relationship", defaultValue, id }: { name?: string; defaultValue?: string; id?: string }) {
  return (
    <select id={id} name={name} required defaultValue={defaultValue ?? ""} className="field">
      <option value="" disabled>
        Choose…
      </option>
      {RELATIONSHIPS.map((r) => (
        <option key={r}>{r}</option>
      ))}
    </select>
  );
}

function Message({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error) return <p className="text-sm font-medium text-danger">{state.error}</p>;
  if (state?.ok) return <p className="text-sm font-medium text-ok">✓ {state.ok}</p>;
  return null;
}

/** New family. Customers can put their own record in straight away. */
export function CreateFamilyForm({ customer }: { customer: boolean }) {
  const [state, action] = useActionState(createFamily, undefined);
  useToastOn(state?.ok, state?.error);
  const [addMe, setAddMe] = useState(true);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="field-label">Family name</span>
        <input name="name" required maxLength={120} placeholder="e.g. Perera family" className="field" />
      </label>
      {customer && (
        <div className="space-y-3 rounded-xl border border-line bg-paper p-4">
          <label className="flex items-center gap-3 text-sm font-medium text-navy">
            <input type="checkbox" name="addMe" checked={addMe} onChange={(e) => setAddMe(e.target.checked)} className="size-5 accent-[#c9a54c]" />
            Add me (my own record) to this family
          </label>
          {addMe && (
            <label className="block">
              <span className="field-label">I am the…</span>
              <RelationshipSelect name="myRelationship" />
            </label>
          )}
        </div>
      )}
      <SubmitButton className="btn btn-gold" pendingText="Creating…">
        Create family
      </SubmitButton>
      <Message state={state} />
    </form>
  );
}

export function RenameFamilyForm({ familyId, name }: { familyId: string; name: string }) {
  const [state, action] = useActionState(renameFamily.bind(null, familyId), undefined);
  useToastOn(state?.ok, state?.error);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1">
        <span className="field-label">Family name</span>
        <input name="name" required maxLength={120} defaultValue={name} className="field" />
      </label>
      <SubmitButton className="btn btn-ghost">Save name</SubmitButton>
      <div className="w-full">
        <Message state={state} />
      </div>
    </form>
  );
}

type Addable = { id: string; fullName: string; passportNumber: string | null };

const norm = (v: string) => v.toLowerCase().replace(/\s+/g, " ").trim();

/** Find a person by name or passport number, then pick them (submits "profileId"). */
function PersonPicker({ people }: { people: Addable[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Addable | null>(people.length === 1 ? people[0] : null);
  const q = norm(query);
  const matches = q
    ? people.filter((p) => norm(p.fullName).includes(q) || norm(p.passportNumber ?? "").replace(/ /g, "").includes(q.replace(/ /g, "")))
    : people;
  const shown = matches.slice(0, 8);
  return (
    <div className="block">
      <span className="field-label" id="person-label">
        Person
      </span>
      <input type="hidden" name="profileId" value={picked?.id ?? ""} />
      {picked ? (
        <div className="flex min-h-[2.875rem] items-center gap-2 rounded-xl border border-[#c9a54c] bg-paper px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-medium text-navy">
            {picked.fullName}
            {picked.passportNumber && <span className="font-mono text-sm text-ink-soft"> · {picked.passportNumber}</span>}
          </span>
          <button type="button" onClick={() => setPicked(null)} className="text-sm font-semibold text-ink-soft hover:text-navy">
            Change
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-labelledby="person-label"
            placeholder="🔍 Type a name or passport number"
            className="field"
            autoComplete="off"
          />
          <ul className="max-h-64 overflow-y-auto rounded-xl border border-line bg-card" role="listbox" aria-labelledby="person-label">
            {shown.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => setPicked(p)}
                  className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-paper"
                >
                  <span className="min-w-0 flex-1 truncate font-medium text-navy">{p.fullName}</span>
                  <span className="shrink-0 font-mono text-sm text-ink-soft">{p.passportNumber ?? "No passport no."}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 py-2.5 text-sm text-ink-soft">No one found. Check the spelling or try part of the passport number.</li>}
          </ul>
          {matches.length > shown.length && (
            <p className="text-xs text-ink-soft">
              Showing {shown.length} of {matches.length}. Type more of the name or passport number to narrow it down.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** Add a member: an existing record, or a new person (a new single record is made for them). */
export function AddMemberPanel({ familyId, addable, staff }: { familyId: string; addable: Addable[]; staff: boolean }) {
  const [tab, setTab] = useState<"new" | "existing">(addable.length ? "existing" : "new");
  const [existingState, existingAction] = useActionState(addExistingMember.bind(null, familyId), undefined);
  const [newState, newAction] = useActionState(addNewMember.bind(null, familyId), undefined);
  useToastOn(existingState?.ok, existingState?.error);
  useToastOn(newState?.ok, newState?.error);
  const tabClass = (on: boolean) => `btn ${on ? "btn-primary" : "btn-ghost"} flex-1 sm:flex-none`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "existing"} onClick={() => setTab("existing")} className={tabClass(tab === "existing")}>
          {staff ? "An existing record" : "Me / an existing record"}
        </button>
        <button type="button" role="tab" aria-selected={tab === "new"} onClick={() => setTab("new")} className={tabClass(tab === "new")}>
          Add a new person
        </button>
      </div>

      {tab === "existing" ? (
        addable.length ? (
          <form action={existingAction} className="grid gap-4 sm:grid-cols-[2fr_1fr_auto] sm:items-start">
            <PersonPicker people={addable} />
            <label className="block">
              <span className="field-label">Relationship</span>
              <RelationshipSelect />
            </label>
            <SubmitButton className="btn btn-gold sm:mt-[1.65rem]" pendingText="Adding…">
              Add to family
            </SubmitButton>
            <div className="sm:col-span-3">
              <Message state={existingState} />
            </div>
          </form>
        ) : (
          <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink-soft">
            Everyone you can add is already in this family. To add someone who has their own account, send them the invite link below.
          </p>
        )
      ) : (
        <form action={newAction} className="grid gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="field-label">Full name (as in passport)</span>
            <input name="fullName" required maxLength={160} className="field" />
          </label>
          <label className="block">
            <span className="field-label">Relationship</span>
            <RelationshipSelect />
          </label>
          <label className="block">
            <span className="field-label">Sex</span>
            <select name="sex" defaultValue="" className="field">
              <option value="">—</option>
              <option>Male</option>
              <option>Female</option>
            </select>
          </label>
          <label className="block">
            <span className="field-label">Date of birth</span>
            <DateInput name="dateOfBirth" />
          </label>
          <label className="block">
            <span className="field-label">Nationality</span>
            <NationalitySelect name="nationality" />
          </label>
          <label className="block">
            <span className="field-label">Passport number</span>
            <input name="passportNumber" maxLength={30} className="field uppercase" />
          </label>
          <label className="block">
            <span className="field-label">Passport expiry date</span>
            <DateInput name="passportExpiryDate" />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <SubmitButton className="btn btn-gold" pendingText="Adding…">
              Add person
            </SubmitButton>
            <span className="text-sm text-ink-soft">Next, you can add their trips, visas, hotels and documents.</span>
          </div>
          <div className="sm:col-span-2">
            <Message state={newState} />
          </div>
        </form>
      )}
    </div>
  );
}

const noSubscribe = () => () => {};

/** Invite link for people who already have their own account (they join with their own record). */
export function InviteLinkPanel({ familyId, token }: { familyId: string; token: string | null }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const url = token ? `${origin}/family/join/${token}` : "";
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">
        For family members who <b>already have their own account</b> (for example your mother). Send them this link. They
        open it while signed in, choose how they are related, and their record joins the family. They keep their own
        sign-in and keep editing their own record. Nothing is copied.
      </p>
      {token ? (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              value={url}
              aria-label="Family invite link"
              onFocus={(e) => e.currentTarget.select()}
              className="field min-w-0 flex-1 font-mono text-sm"
            />
            <button type="button" onClick={copy} className="btn btn-gold">
              {copied ? "Copied ✓" : "Copy link"}
            </button>
            {url && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Join our family on Immigration History: ${url}`)}`}
                target="_blank"
                rel="noopener"
                className="btn btn-ghost"
              >
                Send on WhatsApp
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm("Make a new link? The old link stops working.")) start(() => createInviteLink(familyId));
              }}
              className="btn btn-ghost"
            >
              New link
            </button>
            <button type="button" disabled={pending} onClick={() => start(() => stopInviteLink(familyId))} className="btn btn-danger">
              Turn off link
            </button>
          </div>
        </>
      ) : (
        <button type="button" disabled={pending} onClick={() => start(() => createInviteLink(familyId))} className="btn btn-gold">
          {pending ? "Making link…" : "Make invite link"}
        </button>
      )}
    </div>
  );
}

export function JoinFamilyForm({ token }: { token: string }) {
  const [state, action] = useActionState(joinFamily.bind(null, token), undefined);
  useToastOn(state?.ok, state?.error);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="field-label">In this family, I am the…</span>
        <RelationshipSelect />
      </label>
      <SubmitButton className="btn btn-gold w-full sm:w-auto" pendingText="Joining…">
        Join family
      </SubmitButton>
      <Message state={state} />
    </form>
  );
}

/** Family share link: view only (family page, family PDF, ZIP of everyone's record PDFs). Make, copy, renew or turn off. */
export function FamilyShareLinkPanel({ familyId, token }: { familyId: string; token: string | null }) {
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState("");
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const links = token
    ? [
        { id: "family-share-page", label: "Page link", hint: "Opens the family card, trips, visas and hotels.", url: `${origin}/family/shared/${token}` },
        { id: "family-share-pdf", label: "PDF link", hint: "Opens the family PDF straight away.", url: `${origin}/api/families/${familyId}/pdf?view=1&s=${token}` },
        {
          id: "family-share-zip",
          label: "Download link",
          hint: "Downloads one ZIP: the family PDF and each member's own record PDF.",
          url: `${origin}/api/families/${familyId}/download?s=${token}`,
        },
      ]
    : [];
  const copy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(id);
    } catch {
      setCopied("");
    }
  };
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Links that let anyone who has them <b>view</b> this family: the family card, everyone&apos;s trips, visas and hotels, the
        family PDF and each member&apos;s record PDF. Nobody can change anything with them. Passport scans and other uploaded
        documents are not included. Send them only to people you trust (for example an embassy or travel agent), and turn
        sharing off at any time.
      </p>
      {token ? (
        <>
          {links.map((l) => (
            <div key={l.id} className="space-y-1.5">
              <label htmlFor={l.id} className="block text-sm font-semibold text-navy">
                {l.label} <span className="font-normal text-ink-soft">· {l.hint}</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <input id={l.id} readOnly value={l.url} onFocus={(e) => e.currentTarget.select()} className="field min-w-0 flex-1 font-mono text-sm" />
                <button type="button" onClick={() => copy(l.id, l.url)} className="btn btn-gold">
                  {copied === l.id ? "Copied ✓" : "Copy"}
                </button>
                {l.url && (
                  <a href={`https://wa.me/?text=${encodeURIComponent(l.url)}`} target="_blank" rel="noopener" className="btn btn-ghost">
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (confirm("Make new links? The old links stop working.")) start(() => createFamilyShareLink(familyId));
              }}
              className="btn btn-ghost"
            >
              New links
            </button>
            <button type="button" disabled={pending} onClick={() => start(() => stopFamilyShareLink(familyId))} className="btn btn-danger">
              Turn off sharing
            </button>
          </div>
        </>
      ) : (
        <button type="button" disabled={pending} onClick={() => start(() => createFamilyShareLink(familyId))} className="btn btn-gold">
          {pending ? "Making links…" : "Create family share link"}
        </button>
      )}
    </div>
  );
}
