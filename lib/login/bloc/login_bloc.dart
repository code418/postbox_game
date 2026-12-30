import 'dart:async';

import 'package:bloc/bloc.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:postbox_game/analytics_service.dart';
import 'package:postbox_game/login/bloc/bloc.dart';
import 'package:postbox_game/user_repository.dart';
import 'package:postbox_game/validators.dart';

/// Whether [user]'s sign-in just created the account. Google and Apple have
/// no separate registration step, so a provider's first sign-in is the
/// sign-up and must log `sign_up` like email registration does (otherwise
/// the activation funnel undercounts new players). Auth stamps both times
/// in the same request on creation; the slack covers clock rounding.
bool isFirstSignIn(User user) {
  final created = user.metadata.creationTime;
  final lastSignIn = user.metadata.lastSignInTime;
  if (created == null || lastSignIn == null) return false;
  return lastSignIn.difference(created).abs() < const Duration(seconds: 10);
}

class LoginBloc extends Bloc<LoginEvent, LoginState> {
  final UserRepository _userRepository;

  LoginBloc({required UserRepository userRepository})
      : _userRepository = userRepository,
        super(LoginState.empty()) {
    on<EmailChanged>(_mapEmailChangedToState);
    on<PasswordChanged>(_mapPasswordChangedToState);
    on<LoginWithGooglePressed>(_mapLoginWithGooglePressedToState);
    on<LoginWithApplePressed>(_mapLoginWithApplePressedToState);
    on<LoginWithCredentialsPressed>(_mapLoginWithCredentialsPressedToState);
  }

  Future<void> _mapEmailChangedToState(
    EmailChanged event,
    Emitter<LoginState> emit,
  ) async {
    emit(state.update(
      isEmailValid: Validators.isValidEmail(event.email),
    ));
  }

  Future<void> _mapPasswordChangedToState(
    PasswordChanged event,
    Emitter<LoginState> emit,
  ) async {
    emit(state.update(
      isPasswordValid: Validators.isValidPassword(event.password),
    ));
  }

  Future<void> _mapLoginWithGooglePressedToState(
    LoginWithGooglePressed event,
    Emitter<LoginState> emit,
  ) async {
    emit(LoginState.loading());
    try {
      final user = await _userRepository.signInWithGoogle();
      if (user == null) {
        // User cancelled the Google sign-in dialog
        emit(LoginState.empty());
        return;
      }
      unawaited(Analytics.login(method: 'google'));
      if (isFirstSignIn(user)) unawaited(Analytics.signUp(method: 'google'));
      emit(LoginState.success());
    } on FirebaseAuthException catch (e) {
      unawaited(Analytics.loginFailed(method: 'google', errorCode: e.code.isNotEmpty ? e.code : 'unknown'));
      emit(LoginState.failure(message: _mapFirebaseError(e.code), code: e.code));
    } on GoogleSignInException catch (e) {
      // The plugin's own failures never reach _mapFirebaseError. Most matter
      // little, but "no Google account on this device" must not be answered
      // with "please try again" — retrying is the one thing that cannot work.
      final code = e.code.name;
      unawaited(Analytics.loginFailed(method: 'google', errorCode: code));
      final message = googleSignInFailureMessage(e);
      emit(message == null
          ? LoginState.failure(code: code)
          : LoginState.failure(message: message, code: code));
    } catch (_) {
      unawaited(Analytics.loginFailed(method: 'google', errorCode: 'unknown'));
      emit(LoginState.failure());
    }
  }

  Future<void> _mapLoginWithApplePressedToState(
    LoginWithApplePressed event,
    Emitter<LoginState> emit,
  ) async {
    emit(LoginState.loading());
    try {
      final user = await _userRepository.signInWithApple();
      if (user == null) {
        // User dismissed the Apple sign-in sheet.
        emit(LoginState.empty());
        return;
      }
      unawaited(Analytics.login(method: 'apple'));
      if (isFirstSignIn(user)) unawaited(Analytics.signUp(method: 'apple'));
      emit(LoginState.success());
    } on FirebaseAuthException catch (e) {
      unawaited(Analytics.loginFailed(method: 'apple', errorCode: e.code.isNotEmpty ? e.code : 'unknown'));
      emit(LoginState.failure(message: _mapFirebaseError(e.code), code: e.code));
    } catch (_) {
      unawaited(Analytics.loginFailed(method: 'apple', errorCode: 'unknown'));
      emit(LoginState.failure());
    }
  }

  Future<void> _mapLoginWithCredentialsPressedToState(
    LoginWithCredentialsPressed event,
    Emitter<LoginState> emit,
  ) async {
    emit(LoginState.loading());
    try {
      await _userRepository.signInWithCredentials(event.email, event.password);
      unawaited(Analytics.login(method: 'email'));
      emit(LoginState.success());
    } on FirebaseAuthException catch (e) {
      unawaited(Analytics.loginFailed(method: 'email', errorCode: e.code.isNotEmpty ? e.code : 'unknown'));
      emit(LoginState.failure(message: _mapFirebaseError(e.code), code: e.code));
    } catch (_) {
      unawaited(Analytics.loginFailed(method: 'email', errorCode: 'unknown'));
      emit(LoginState.failure());
    }
  }

  static String _mapFirebaseError(String code) {
    switch (code) {
      // Signed in with Google or Apple, but the email already belongs to an
      // account made another way, and Firebase allows one account per email.
      // Retrying can't help, so say what will. Not an enumeration leak: the
      // provider has just proved the player owns this address.
      case 'account-exists-with-different-credential':
        return 'That email already has an account. Sign in the way you did '
            'the first time: Google, Apple, or email and password.';
      // user-not-found and wrong-password are merged into the same generic
      // message as invalid-credential to avoid leaking which emails have
      // accounts (enumeration attack surface). Newer Firebase Auth with
      // email-enumeration protection enabled only ever returns
      // invalid-credential, but we normalise for older SDKs and for projects
      // where the setting is off.
      case 'user-not-found':
      case 'wrong-password':
      case 'invalid-credential':
        // A Google or Apple account has no password, so trying one lands
        // here too, and Firebase won't say which it was.
        return 'Email or password is incorrect. If you joined with Google '
            'or Apple, use that button instead.';
      case 'invalid-email':
        return 'That email address isn\'t valid.';
      case 'user-disabled':
        return 'This account has been disabled.';
      case 'too-many-requests':
        return 'Too many attempts. Please wait and try again.';
      case 'network-request-failed':
        return 'No internet connection.';
      default:
        return 'Sign in failed. Please try again.';
    }
  }
}
