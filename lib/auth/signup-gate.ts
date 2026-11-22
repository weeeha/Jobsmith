// Hosted copies take public sign-up; a self-hosted copy takes the first
// account, then only while ALLOW_SIGNUP is on.
export function signUpAllowed(userCount: number, allowSignup: boolean, hosted = false): boolean {
  return userCount === 0 || hosted || allowSignup;
}
