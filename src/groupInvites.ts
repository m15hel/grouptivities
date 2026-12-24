// Inviting someone by their email address, so the group is on their home list when they sign in with it.
//   invites/{email in lower case}/groups/{groupId}   { groupName, invitedBy, createdAt }
// Only members of the group can write one; only the person with that address can read or remove it. Joining still takes
// adding their own calendar.

import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, type Firestore } from "firebase/firestore";
import type { User } from "firebase/auth";
import { rememberGroup, type MyGroup } from "./groups";

export async function saveInvite(db: Firestore, email: string, group: MyGroup, invitedBy: string): Promise<void> {
  await setDoc(doc(db, "invites", email.trim().toLowerCase(), "groups", group.id), {
    groupName: group.name,
    invitedBy,
    createdAt: serverTimestamp(),
  });
}

/** Moves any groups the person has been invited to onto their own list. */
export async function acceptInvites(db: Firestore, user: Pick<User, "uid" | "email" | "emailVerified">): Promise<void> {
  if (!user.email || !user.emailVerified) return;
  const email = user.email.toLowerCase();
  const invites = await getDocs(collection(db, "invites", email, "groups"));
  // One invite that fails stays for next time, without holding back the others.
  await Promise.allSettled(
    invites.docs.map(async (invite) => {
      const listed = await getDoc(doc(db, "users", user.uid, "groups", invite.id));
      if (!listed.exists()) await rememberGroup(db, user.uid, invite.id, String(invite.data().groupName));
      await deleteDoc(doc(db, "invites", email, "groups", invite.id));
    }),
  );
}
