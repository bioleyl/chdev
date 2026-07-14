import 'dotenv/config';
import 'reflect-metadata';
import { createInterface } from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import { ROLE_ENUM, roleSchema } from '@chdev/common';
import { UserEntity } from '../entities/user.entity.js';
import { AppDataSource } from './connection.js';
import type { Role } from '@chdev/common';

const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = (question: string) => rl.question(question);

async function askRole(promptText: string, fallback?: Role): Promise<Role | undefined> {
  const raw = await ask(promptText);
  if (!raw.trim() && fallback) return fallback;
  if (!raw.trim()) return undefined;
  const result = roleSchema.safeParse(raw.trim().toUpperCase());
  if (!result.success) {
    console.log(`  Rôle invalide. Valeurs possibles: ${Object.values(ROLE_ENUM).join(', ')}`);
    return askRole(promptText, fallback);
  }
  return result.data;
}

async function listUsers(): Promise<void> {
  const repo = AppDataSource.getRepository(UserEntity);
  const users = await repo.find();
  if (users.length === 0) {
    console.log('  Aucun utilisateur.');
    return;
  }
  for (const user of users) {
    console.log(`  #${user.id}  ${user.email}  [${user.role}]`);
  }
}

async function addUser(): Promise<void> {
  const repo = AppDataSource.getRepository(UserEntity);
  const email = (await ask('Email: ')).trim();

  const existing = await repo.findOneBy({ email });
  if (existing) {
    console.log('  Un utilisateur avec cet email existe déjà.');
    return;
  }

  const password = await ask('Mot de passe (min. 8 caractères): ');
  if (password.length < 8) {
    console.log('  Le mot de passe doit contenir au moins 8 caractères.');
    return;
  }

  const role = await askRole(`Rôle [${ROLE_ENUM.VIEWER}] (${Object.values(ROLE_ENUM).join('/')}): `, ROLE_ENUM.VIEWER);
  if (!role) return;

  const hashedPassword = await bcrypt.hash(password, 10);
  const user = await repo.save(repo.create({ email, password: hashedPassword, role }));
  console.log(`  ✓ Créé: #${user.id} ${user.email} [${user.role}]`);
}

async function findUserByEmail(): Promise<UserEntity | null> {
  const repo = AppDataSource.getRepository(UserEntity);
  const email = (await ask('Email de l\'utilisateur: ')).trim();
  const user = await repo.findOneBy({ email });
  if (!user) {
    console.log('  Aucun utilisateur avec cet email.');
    return null;
  }
  return user;
}

async function updateUser(): Promise<void> {
  const repo = AppDataSource.getRepository(UserEntity);
  const user = await findUserByEmail();
  if (!user) return;

  console.log(`  Utilisateur actuel: #${user.id} ${user.email} [${user.role}]`);
  const newEmail = (await ask(`Nouvel email (laisser vide pour garder "${user.email}"): `)).trim();
  const newPassword = await ask('Nouveau mot de passe (laisser vide pour ne pas changer): ');
  const newRole = await askRole(`Nouveau rôle (laisser vide pour garder "${user.role}", ${Object.values(ROLE_ENUM).join('/')}): `);

  if (newPassword && newPassword.length < 8) {
    console.log('  Le mot de passe doit contenir au moins 8 caractères. Annulé.');
    return;
  }

  if (newEmail) user.email = newEmail;
  if (newPassword) user.password = await bcrypt.hash(newPassword, 10);
  if (newRole) user.role = newRole;

  await repo.save(user);
  console.log(`  ✓ Mis à jour: #${user.id} ${user.email} [${user.role}]`);
}

async function deleteUser(): Promise<void> {
  const repo = AppDataSource.getRepository(UserEntity);
  const user = await findUserByEmail();
  if (!user) return;

  const confirm = await ask(`  Confirmer la suppression de ${user.email} ? (o/N): `);
  if (confirm.trim().toLowerCase() !== 'o') {
    console.log('  Annulé.');
    return;
  }

  await repo.delete(user.id);
  console.log(`  ✓ Supprimé: ${user.email}`);
}

async function mainMenu(): Promise<void> {
  console.log('\nGestion des utilisateurs');
  console.log('  1) Lister');
  console.log('  2) Ajouter');
  console.log('  3) Modifier');
  console.log('  4) Supprimer');
  console.log('  5) Quitter');
  const choice = (await ask('Choix: ')).trim();

  switch (choice) {
    case '1':
      await listUsers();
      break;
    case '2':
      await addUser();
      break;
    case '3':
      await updateUser();
      break;
    case '4':
      await deleteUser();
      break;
    case '5':
      return;
    default:
      console.log('  Choix invalide.');
  }

  await mainMenu();
}

async function run(): Promise<void> {
  await AppDataSource.initialize();
  try {
    await mainMenu();
  } finally {
    rl.close();
    await AppDataSource.destroy();
  }
}

run().catch((error) => {
  console.error('Erreur:', error);
  process.exit(1);
});
