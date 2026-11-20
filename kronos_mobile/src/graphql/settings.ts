// Copied from the inline gql in kronos_frontend/app/(main)/settings/_components/ChangePassword.tsx.
// The web interpolates the passwords into the query string; here they are variables.
// Arguments checked against Kronos_Backend apis/schema/mutation/user/change_password.py
// (email optional, password + new_password required).
import { gql } from "@apollo/client";

export const CHANGE_PASSWORD = gql`
  mutation ChangePassword($password: String!, $newPassword: String!, $email: String) {
    ChangePassword(password: $password, newPassword: $newPassword, email: $email) {
      Response
    }
  }
`;
